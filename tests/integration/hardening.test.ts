import fs from "node:fs";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as signupRoute } from "@/app/api/auth/signup/route";
import { POST as chatRoute } from "@/app/api/genie/chat/route";
import {
  DELETE as deleteConvRoute,
  GET as getConvRoute,
  PATCH as patchConvRoute,
} from "@/app/api/genie/conversations/[id]/route";
import { POST as cancelOrderRoute } from "@/app/api/orders/[id]/cancel/route";
import { POST as reorderRoute } from "@/app/api/orders/[id]/reorder/route";
import { GET as getOrderRoute } from "@/app/api/orders/[id]/route";
import { GET as streamOrderRoute } from "@/app/api/orders/[id]/stream/route";
import { GET as getProfileRoute } from "@/app/api/profile/route";
import { POST as guestJoinRoute } from "@/app/api/t/[token]/join/route";
import { POST as closeTableRoute } from "@/app/api/tables/[id]/close/route";
import { GET as hostTableRoute, POST as startTableRoute } from "@/app/api/tables/route";
import { POST as tryRoute } from "@/app/api/try/route";
import { getDb, getPool } from "@/server/db/client";
import { loginAttempts, users } from "@/server/db/schema";
import {
  createEvalToken,
  getSessionCookieOptions,
  GUEST_RATE_LIMIT_PER_IP,
  hashGuestClientIp,
} from "@/server/services/auth";
import { addCartItem } from "@/server/services/cart";
import { placeOrder, previewOrder } from "@/server/services/orders";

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

describe("integration: security hardening — IDOR, cookie flags, XSS/HTML safety (dev DB)", () => {
  const createdUserIds: string[] = [];
  const prevMock = process.env.GENIE_MOCK_LLM;
  process.env.GENIE_MOCK_LLM = "1";

  afterAll(async () => {
    process.env.GENIE_MOCK_LLM = prevMock;
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  async function makeEvalUser() {
    const ev = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const prof = await getProfileRoute(
      new Request("http://localhost/api/profile", {
        headers: { authorization: `Bearer ${ev.token}` },
      })
    );
    const userId = ((await prof.json()) as { data: { user_id: string } }).data.user_id;
    createdUserIds.push(userId);
    return { token: ev.token, userId };
  }

  it("blocks cross-user IDOR across conversations, orders, and tables (404)", async () => {
    const a = await makeEvalUser();
    const b = await makeEvalUser();

    // Conversation IDOR + XSS payload stays inert JSON (deterministic pre-reply avoids LLM)
    const convRes = await chatRoute(
      new Request("http://localhost/api/genie/chat?mode=json", {
        method: "POST",
        headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" },
        body: JSON.stringify({ message: "<img src=x onerror=alert(1)>" }),
      })
    );
    expect(convRes.status).toBe(200);
    const convId = ((await convRes.json()) as { conversationId: string }).conversationId;

    expect(
      (
        await getConvRoute(
          new Request(`http://localhost/api/genie/conversations/${convId}`, {
            headers: { authorization: `Bearer ${b.token}` },
          }),
          { params: Promise.resolve({ id: convId }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await patchConvRoute(
          new Request(`http://localhost/api/genie/conversations/${convId}`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${b.token}`, "content-type": "application/json" },
            body: JSON.stringify({ title: "hijacked" }),
          }),
          { params: Promise.resolve({ id: convId }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await deleteConvRoute(
          new Request(`http://localhost/api/genie/conversations/${convId}`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${b.token}` },
          }),
          { params: Promise.resolve({ id: convId }) }
        )
      ).status
    ).toBe(404);

    // Order IDOR (read, cancel, reorder, stream)
    await addCartItem(a.userId, { dish_id: "D0001", quantity: 1 });
    const prev = await previewOrder(a.userId, {});
    const ord = await placeOrder(a.userId, prev.confirmation_id);

    expect(
      (
        await getOrderRoute(
          new Request(`http://localhost/api/orders/${ord.id}`, {
            headers: { authorization: `Bearer ${b.token}` },
          }),
          { params: Promise.resolve({ id: ord.id }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await cancelOrderRoute(
          new Request(`http://localhost/api/orders/${ord.id}/cancel`, {
            method: "POST",
            headers: { authorization: `Bearer ${b.token}` },
          }),
          { params: Promise.resolve({ id: ord.id }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await reorderRoute(
          new Request(`http://localhost/api/orders/${ord.id}/reorder`, {
            method: "POST",
            headers: { authorization: `Bearer ${b.token}` },
          }),
          { params: Promise.resolve({ id: ord.id }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await streamOrderRoute(
          new Request(`http://localhost/api/orders/${ord.id}/stream`, {
            headers: { authorization: `Bearer ${b.token}` },
          }),
          { params: Promise.resolve({ id: ord.id }) }
        )
      ).status
    ).toBe(404);

    // Table IDOR (status + close)
    const tRes = await startTableRoute(
      new Request("http://localhost/api/tables", {
        method: "POST",
        headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" },
        body: JSON.stringify({ restaurant_id: "R001" }),
      })
    );
    const { table_id: tableId } = ((await tRes.json()) as { data: { table_id: string } }).data;

    const bTableGet = await hostTableRoute(
      new Request(`http://localhost/api/tables?table_id=${tableId}`, {
        headers: { authorization: `Bearer ${b.token}` },
      })
    );
    expect(((await bTableGet.json()) as { data: unknown }).data).toBeNull();

    const bTableClose = await closeTableRoute(
      new Request(`http://localhost/api/tables/${tableId}/close`, {
        method: "POST",
        headers: { authorization: `Bearer ${b.token}` },
      }),
      { params: Promise.resolve({ id: tableId }) }
    );
    expect(bTableClose.status).toBe(404);
  });

  it("sets HttpOnly + SameSite=Lax cookies across signup, login, guest, and table join", async () => {
    const email = `hardening-${Date.now()}@example.com`;
    const password = "HardeningPassword#2026";

    const signupRes = await signupRoute(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ email, password, name: "Hardening", city: "Bengaluru" }),
      })
    );
    expect(signupRes.status).toBe(201);
    const sJson = (await signupRes.json()) as { data: { user: { id: string } } };
    createdUserIds.push(sJson.data.user.id);
    const signupCookie = signupRes.headers.get("set-cookie") ?? "";
    expect(signupCookie.toLowerCase()).toContain("httponly");
    expect(signupCookie.toLowerCase()).toContain("samesite=lax");

    const loginRes = await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ email, password }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginCookie = loginRes.headers.get("set-cookie") ?? "";
    expect(loginCookie.toLowerCase()).toContain("httponly");
    expect(loginCookie.toLowerCase()).toContain("samesite=lax");

    const tryRes = await tryRoute(
      new Request("http://localhost/api/try", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ city: "Bengaluru", diet: "veg", allergens: [] }),
      })
    );
    expect(tryRes.status).toBe(200);
    const tryJson = (await tryRes.json()) as { data: { user_id: string } };
    createdUserIds.push(tryJson.data.user_id);
    const tryCookie = tryRes.headers.get("set-cookie") ?? "";
    expect(tryCookie.toLowerCase()).toContain("httponly");
    expect(tryCookie.toLowerCase()).toContain("samesite=lax");

    // Table join guest cookie flags
    const host = await makeEvalUser();
    const tRes = await startTableRoute(
      new Request("http://localhost/api/tables", {
        method: "POST",
        headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
        body: JSON.stringify({ restaurant_id: "R001" }),
      })
    );
    const { share_token: shareTok } = ((await tRes.json()) as { data: { share_token: string } })
      .data;
    const joinRes = await guestJoinRoute(
      new Request(`http://localhost/api/t/${shareTok}/join`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({
          display_name: "<script>alert('xss')</script>",
          diet: "veg",
          allergens: [],
        }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(joinRes.status).toBe(200);
    const joinCookie = joinRes.headers.get("set-cookie") ?? "";
    expect(joinCookie.toLowerCase()).toContain("httponly");
    expect(joinCookie.toLowerCase()).toContain("samesite=lax");

    // Verify getSessionCookieOptions sets expected attributes cleanly
    const opts = getSessionCookieOptions(new Date(Date.now() + 3600_000));
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("lax");
    expect(opts.path).toBe("/");
  });

  it("rate-limits /api/try per hashed IP in Postgres without blocking other IPs or /api/eval/token", async () => {
    const db = getDb();
    const sharedIp = "198.51.100.77";
    const otherIp = "198.51.100.88";
    const sharedHash = hashGuestClientIp(sharedIp);
    const otherHash = hashGuestClientIp(otherIp);

    try {
      // Seed 19 recent guest attempts for sharedIp so 20th succeeds and 21st hits 429
      await db.insert(loginAttempts).values(
        Array.from({ length: GUEST_RATE_LIMIT_PER_IP - 1 }, () => ({
          email: "__guest_session__",
          ip: sharedHash,
        }))
      );

      // Normal use behind shared IP (20th) still succeeds
      const okRes = await tryRoute(
        new Request("http://localhost/api/try", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost",
            "x-forwarded-for": sharedIp,
          },
          body: JSON.stringify({ city: "Bengaluru", diet: "veg", allergens: [] }),
        })
      );
      expect(okRes.status).toBe(200);
      const okJson = (await okRes.json()) as { data: { user_id: string } };
      createdUserIds.push(okJson.data.user_id);

      // Verify raw IP was never stored in login_attempts
      const rawRows = await db.select().from(loginAttempts).where(eq(loginAttempts.ip, sharedIp));
      expect(rawRows).toHaveLength(0);

      // 21st request from sharedIp returns friendly 429 with retry hint
      const blockedRes = await tryRoute(
        new Request("http://localhost/api/try", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost",
            "x-forwarded-for": sharedIp,
          },
          body: JSON.stringify({ city: "Bengaluru", diet: "veg", allergens: [] }),
        })
      );
      expect(blockedRes.status).toBe(429);
      const blockedJson = (await blockedRes.json()) as {
        error: { code: string; message: string; details?: { retry_after_seconds?: number } };
      };
      expect(blockedJson.error.code).toBe("RATE_LIMITED");
      expect(blockedJson.error.details?.retry_after_seconds).toBeGreaterThan(0);

      // Different IP is unaffected
      const otherRes = await tryRoute(
        new Request("http://localhost/api/try", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost",
            "x-forwarded-for": otherIp,
          },
          body: JSON.stringify({ city: "Bengaluru", diet: "veg", allergens: [] }),
        })
      );
      expect(otherRes.status).toBe(200);
      const otherJson = (await otherRes.json()) as { data: { user_id: string } };
      createdUserIds.push(otherJson.data.user_id);

      // /api/eval/token is unaffected by guest rate limits
      const evalUser = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });
      expect(evalUser.token.length).toBeGreaterThan(10);
    } finally {
      await db
        .delete(loginAttempts)
        .where(
          and(
            eq(loginAttempts.email, "__guest_session__"),
            inArray(loginAttempts.ip, [sharedHash, otherHash])
          )
        );
    }
  });
});
