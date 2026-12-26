import fs from "node:fs";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { POST as tryRoute } from "@/app/api/try/route";
import { POST as transcribeRoute } from "@/app/api/voice/transcribe/route";
import { getDb, getPool } from "@/server/db/client";
import { users, voiceRateEvents } from "@/server/db/schema";
import { createEvalToken } from "@/server/services/auth";
import { MAX_VOICE_BYTES, VOICE_GUEST_MAX_PER_WINDOW } from "@/server/services/voice";

function loadEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    const key = m[1].trim();
    const val = m[2].trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

function extractSessionCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0] ?? "";
}

function makeAudioForm(bytes: Uint8Array, mime = "audio/mp4", lang = "hi-IN", durationMs = 2400) {
  const form = new FormData();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  form.append("audio", new File([copy], "voice.m4a", { type: mime }));
  form.append("lang", lang);
  form.append("duration_ms", String(durationMs));
  return form;
}

describe("integration: POST /api/voice/transcribe with mock Groq Whisper (dev DB)", () => {
  const createdUserIds: string[] = [];
  const prevGroq = process.env.GROQ_API_KEY;
  const prevMock = process.env.GENIE_MOCK_LLM;

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.GROQ_API_KEY = prevGroq;
    process.env.GENIE_MOCK_LLM = prevMock;
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  async function makeGuestCookie() {
    const res = await tryRoute(
      new Request("http://localhost/api/try", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ city: "Bengaluru", diet: "veg", allergens: [] }),
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { user_id: string } };
    createdUserIds.push(json.data.user_id);
    return { userId: json.data.user_id, cookie: extractSessionCookie(res) };
  }

  it("requires session/guest cookie and valid Origin header", async () => {
    const unauth = await transcribeRoute(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: makeAudioForm(new Uint8Array([1, 2, 3])),
      })
    );
    expect(unauth.status).toBe(401);

    const evalTok = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const bearerOnly = await transcribeRoute(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        headers: {
          authorization: `Bearer ${evalTok.token}`,
          origin: "http://localhost",
        },
        body: makeAudioForm(new Uint8Array([1, 2, 3])),
      })
    );
    expect(bearerOnly.status).toBe(401);

    const guest = await makeGuestCookie();
    const badOrigin = await transcribeRoute(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        headers: {
          cookie: guest.cookie,
          origin: "https://evil.example",
        },
        body: makeAudioForm(new Uint8Array([1, 2, 3])),
      })
    );
    expect(badOrigin.status).toBe(403);
  });

  it("transcribes guest audio via mock Groq Whisper, transliterates Devanagari, and enforces size/duration/DB rate limits", async () => {
    const guest = await makeGuestCookie();
    process.env.GROQ_API_KEY = "mock-groq-key-for-test";
    process.env.GENIE_MOCK_LLM = "0";

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          text: "मुझे spicy veg biryani चाहिए 300 के अंदर",
          duration: 3.1,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    // Rejects > 1 MB and > 20s before burning rate limit
    const tooBig = await transcribeRoute(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        headers: { cookie: guest.cookie, origin: "http://localhost" },
        body: makeAudioForm(new Uint8Array(MAX_VOICE_BYTES + 1)),
      })
    );
    expect(tooBig.status).toBe(413);

    const tooLong = await transcribeRoute(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        headers: { cookie: guest.cookie, origin: "http://localhost" },
        body: makeAudioForm(new Uint8Array([1, 2, 3, 4]), "audio/mp4", "hi-IN", 25_000),
      })
    );
    expect(tooLong.status).toBe(400);

    // First 10 valid guest requests succeed and transliterate Hindi Devanagari to Hinglish
    for (let i = 0; i < VOICE_GUEST_MAX_PER_WINDOW; i += 1) {
      const okRes = await transcribeRoute(
        new Request("http://localhost/api/voice/transcribe", {
          method: "POST",
          headers: { cookie: guest.cookie, origin: "http://localhost" },
          body: makeAudioForm(new Uint8Array([1, 2, 3, 4]), "audio/mp4", "hi-IN", 3100),
        })
      );
      expect(okRes.status).toBe(200);
      if (i === 0) {
        const body = (await okRes.json()) as {
          data: { transcript: string; provider: string; model: string; transliterated: boolean };
        };
        expect(body.data.transcript).toBe("mujhe spicy veg biryani chahiye 300 ke andar");
        expect(body.data.provider).toBe("groq-whisper");
        expect(body.data.model).toBe("whisper-large-v3-turbo");
        expect(body.data.transliterated).toBe(true);
      }
    }

    // 11th request hits DB-backed rate limit cleanly without calling Groq again
    const callsBeforeLimit = fetchMock.mock.calls.length;
    const rateLimited = await transcribeRoute(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        headers: { cookie: guest.cookie, origin: "http://localhost" },
        body: makeAudioForm(new Uint8Array([1, 2, 3, 4])),
      })
    );
    expect(rateLimited.status).toBe(429);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeLimit);

    // DB stores only rate-limit timestamps, never audio or transcripts
    const rows = await getDb()
      .select()
      .from(voiceRateEvents)
      .where(eq(voiceRateEvents.userId, guest.userId));
    expect(rows.length).toBe(VOICE_GUEST_MAX_PER_WINDOW);
  });
});
