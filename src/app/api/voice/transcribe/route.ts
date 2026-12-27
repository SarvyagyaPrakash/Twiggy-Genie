import { NextResponse } from "next/server";
import { AppError } from "@/server/contracts/errors";
import { handleApiError } from "@/server/contracts/http";
import { assertOriginForCookieWrite, requireSessionUser } from "@/server/services/auth";
import {
  enforceVoiceRateLimit,
  MAX_VOICE_BYTES,
  MAX_VOICE_SECONDS,
  transcribeAudioWithGroq,
} from "@/server/services/voice";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser(request);
    assertOriginForCookieWrite(request, user.authKind);

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new AppError(400, "INVALID_MULTIPART", "Request body must be multipart form data.");
    }

    const audioEntry = formData.get("audio") ?? formData.get("file");
    if (!audioEntry || !(audioEntry instanceof Blob)) {
      throw new AppError(400, "MISSING_AUDIO", "An audio file field is required.");
    }

    if (audioEntry.size <= 0) {
      throw new AppError(400, "EMPTY_AUDIO", "Recorded audio clip was empty.");
    }
    if (audioEntry.size > MAX_VOICE_BYTES) {
      throw new AppError(413, "AUDIO_TOO_LARGE", "Audio clip exceeds the 1 MB limit.");
    }

    const rawDuration = formData.get("duration_ms");
    let clientDurationMs: number | undefined;
    if (typeof rawDuration === "string" && rawDuration.trim()) {
      const parsed = Number(rawDuration);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new AppError(400, "INVALID_DURATION", "duration_ms must be a positive number.");
      }
      if (parsed > MAX_VOICE_SECONDS * 1000 + 500) {
        throw new AppError(400, "AUDIO_TOO_LONG", "Audio clip must be 20 seconds or shorter.");
      }
      clientDurationMs = parsed;
    }

    const rawLang = formData.get("lang");
    const languageHint = typeof rawLang === "string" && rawLang.trim() ? rawLang.trim() : "auto";
    const audioBytes = new Uint8Array(await audioEntry.arrayBuffer());

    await enforceVoiceRateLimit(user.userId);

    const result = await transcribeAudioWithGroq({
      audioBytes,
      mimeType: audioEntry.type || "audio/webm",
      languageHint,
      clientDurationMs,
    });

    return NextResponse.json({ data: result }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
