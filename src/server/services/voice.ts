import { and, eq, gt, sql } from "drizzle-orm";
import { detectSpeechLanguage, type SpeechLang } from "@/lib/voice";
import { AppError } from "@/server/contracts/errors";
import { getDb } from "@/server/db/client";
import { users, voiceRateEvents } from "@/server/db/schema";
import { isMockLlmEnabled } from "@/server/llm/mock";

export const GROQ_WHISPER_MODEL = "whisper-large-v3-turbo";
export const GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions";

export const MAX_VOICE_BYTES = 1024 * 1024; // 1 MB
export const MAX_VOICE_SECONDS = 20;
export const VOICE_RATE_WINDOW_MINUTES = 15;
export const VOICE_GUEST_MAX_PER_WINDOW = 10;
export const VOICE_USER_MAX_PER_WINDOW = 20;

export const VOICE_WHISPER_PROMPT =
  "Order spicy veg biryani, paneer tikka, masala dosa, dal makhani, gulab jamun, under 300, no peanuts, haan kar do, nahi rehne do, 300 ke andar";

export const ALLOWED_VOICE_MIME_TYPES = new Set([
  "audio/webm",
  "video/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/flac",
]);

const MIME_TO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/flac": "flac",
};

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const DEVANAGARI_WORD_MAP: Record<string, string> = {
  मुझे: "mujhe",
  चाहिए: "chahiye",
  चाहिये: "chahiye",
  हाँ: "haan",
  हां: "haan",
  नहीं: "nahi",
  नही: "nahi",
  ठीक: "theek",
  है: "hai",
  हैं: "hain",
  हूँ: "hoon",
  हूं: "hoon",
  कर: "kar",
  दो: "do",
  एक: "ek",
  तीन: "teen",
  चार: "chaar",
  पांच: "paanch",
  पाँच: "paanch",
  छह: "chhe",
  सात: "saat",
  आठ: "aath",
  नौ: "nau",
  दस: "das",
  के: "ke",
  अंदर: "andar",
  अन्दर: "andar",
  में: "mein",
  से: "se",
  को: "ko",
  का: "ka",
  की: "ki",
  और: "aur",
  या: "ya",
  कुछ: "kuch",
  कोई: "koi",
  कम: "kam",
  ज्यादा: "zyada",
  ज़्यादा: "zyada",
  स्पाइसी: "spicy",
  तीखा: "teekha",
  मीठा: "meetha",
  हल्का: "halka",
  वेज: "veg",
  जैन: "jain",
  बिरयानी: "biryani",
  पनीर: "paneer",
  टिक्का: "tikka",
  मसाला: "masala",
  डोसा: "dosa",
  इडली: "idli",
  दाल: "dal",
  खाना: "khana",
  ऑर्डर: "order",
  कैंसल: "cancel",
  रुको: "ruko",
  प्लीज: "please",
  रुपये: "rupees",
  रुपए: "rupees",
  पीनट: "peanut",
  मूंगफली: "peanut",
  बिना: "bina",
  रहने: "rehne",
  मत: "mat",
  बजट: "budget",
  बिलकुल: "bilkul",
  बिल्कुल: "bilkul",
  करो: "karo",
  बदल: "badal",
  गुलाब: "gulab",
  जामुन: "jamun",
  समोसा: "samosa",
  चाट: "chaat",
  चिकन: "chicken",
  मटन: "mutton",
  रोटी: "roti",
  नान: "naan",
  थाली: "thali",
  लस्सी: "lassi",
  चाय: "chai",
  कॉफी: "coffee",
  पाव: "pav",
  भाजी: "bhaji",
  छोले: "chole",
  भटूरे: "bhature",
  पुलाव: "pulao",
  खिचड़ी: "khichdi",
  रसमलाई: "rasmalai",
};

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

const INDEP_VOWELS: Record<string, string> = {
  अ: "a",
  आ: "aa",
  इ: "i",
  ई: "ee",
  उ: "u",
  ऊ: "oo",
  ऋ: "ri",
  ए: "e",
  ऐ: "ai",
  ओ: "o",
  औ: "au",
  ऑ: "o",
  ऍ: "e",
};

const CONSONANTS: Record<string, string> = {
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  ङ: "ng",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ञ: "ny",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  ण: "n",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  प: "p",
  फ: "ph",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
  क़: "q",
  ख़: "kh",
  ग़: "g",
  ज़: "z",
  ड़: "r",
  ढ़: "rh",
  फ़: "f",
  य़: "y",
};

const NUKTA_MAP: Record<string, string> = {
  क: "q",
  ख: "kh",
  ग: "g",
  ज: "z",
  ड: "r",
  ढ: "rh",
  फ: "f",
  य: "y",
};

const MATRAS: Record<string, string> = {
  "\u093E": "aa", // ा
  "\u093F": "i", // ि
  "\u0940": "ee", // ी
  "\u0941": "u", // ु
  "\u0942": "oo", // ू
  "\u0943": "ri", // ृ
  "\u0945": "e", // ॅ
  "\u0947": "e", // े
  "\u0948": "ai", // ै
  "\u0949": "o", // ॉ
  "\u094B": "o", // ो
  "\u094C": "au", // ौ
};

const HALANT = "\u094D";
const NUKTA = "\u093C";

function transliterateDevanagariWord(word: string): string {
  const mapped = DEVANAGARI_WORD_MAP[word];
  if (mapped) return mapped;

  const chars = [...word];
  let out = "";

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (DEVANAGARI_DIGITS[ch] !== undefined) {
      out += DEVANAGARI_DIGITS[ch];
      continue;
    }
    if (ch === "।" || ch === "॥") {
      out += ".";
      continue;
    }
    if (INDEP_VOWELS[ch] !== undefined) {
      out += INDEP_VOWELS[ch];
      continue;
    }
    if (ch === "\u0902" || ch === "\u0901") {
      out += "n";
      continue;
    }
    if (ch === "\u0903") {
      out += "h";
      continue;
    }

    if (CONSONANTS[ch] !== undefined) {
      let base = CONSONANTS[ch];
      if (chars[i + 1] === NUKTA) {
        base = NUKTA_MAP[ch] ?? base;
        i += 1;
      }
      out += base;
      const next = chars[i + 1];
      if (next === HALANT) {
        i += 1;
        continue;
      }
      if (next && MATRAS[next] !== undefined) {
        out += MATRAS[next];
        i += 1;
        continue;
      }
      // Drop inherent schwa at the end of multi-character words (standard Hindi pronunciation).
      const hasMoreDevanagari = chars
        .slice(i + 1)
        .some((c) => CONSONANTS[c] !== undefined || INDEP_VOWELS[c] !== undefined);
      if (hasMoreDevanagari || chars.length === 1) {
        out += "a";
      }
      continue;
    }

    if (MATRAS[ch] === undefined && ch !== HALANT && ch !== NUKTA) {
      out += ch;
    }
  }

  return out;
}

/** Convert Devanagari Hindi text returned by Whisper into Roman-script Hinglish. */
export function transliterateDevanagariToRoman(text: string): {
  text: string;
  transliterated: boolean;
} {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed || !DEVANAGARI_RE.test(trimmed)) {
    return { text: trimmed, transliterated: false };
  }

  const converted = trimmed.replace(/[\u0900-\u097F]+/g, (segment) =>
    transliterateDevanagariWord(segment)
  );
  return {
    text: converted.replace(/\s+/g, " ").trim(),
    transliterated: true,
  };
}

export function normalizeAudioMimeType(rawMime: string): string {
  return rawMime.split(";")[0]?.trim().toLowerCase() || "";
}

/** Parse WAV RIFF header duration when audio/wav is uploaded; returns null for non-WAV formats. */
export function checkWavDurationSeconds(bytes: Uint8Array, mimeType: string): number | null {
  if (!mimeType.includes("wav")) return null;
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== "RIFF" || wave !== "WAVE") return null;

  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === "fmt " && offset + 20 <= bytes.byteLength) {
      byteRate = view.getUint32(offset + 16, true);
    } else if (chunkId === "data") {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (byteRate <= 0 || dataSize <= 0) return null;
  return dataSize / byteRate;
}

export async function enforceVoiceRateLimit(userId: string): Promise<{
  limit: number;
  remaining: number;
}> {
  const db = getDb();
  const [userRow] = await db
    .select({ isDemo: users.isDemo })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const limit = userRow?.isDemo ? VOICE_GUEST_MAX_PER_WINDOW : VOICE_USER_MAX_PER_WINDOW;
  const cutoff = new Date(Date.now() - VOICE_RATE_WINDOW_MINUTES * 60 * 1000);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(voiceRateEvents)
    .where(and(eq(voiceRateEvents.userId, userId), gt(voiceRateEvents.createdAt, cutoff)));

  const used = countRow?.count ?? 0;
  if (used >= limit) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      `Voice transcription limit (${limit} per ${VOICE_RATE_WINDOW_MINUTES} minutes) reached. Falling back to browser voice or typing.`
    );
  }

  await db.insert(voiceRateEvents).values({ userId });
  return { limit, remaining: Math.max(0, limit - used - 1) };
}

export interface WhisperTranscribeInput {
  audioBytes: Uint8Array;
  mimeType: string;
  languageHint?: string;
  clientDurationMs?: number;
}

export interface WhisperTranscribeResponse {
  transcript: string;
  language: "en" | "hi";
  detected_lang: SpeechLang;
  provider: "groq-whisper" | "mock-whisper";
  model: string;
  transliterated: boolean;
}

export interface WhisperDeps {
  transcriber?: (params: {
    audioBytes: Uint8Array;
    mimeType: string;
    fileName: string;
    language: "en" | "hi" | "auto";
    prompt: string;
  }) => Promise<{ text: string; duration?: number; language?: string }>;
}

export function normalizeWhisperLanguage(hint?: string): "en" | "hi" | "auto" {
  const clean = (hint ?? "").trim().toLowerCase();
  if (!clean || clean === "auto") return "auto";
  return clean === "hi" || clean.startsWith("hi-") ? "hi" : "en";
}

export async function transcribeAudioWithGroq(
  input: WhisperTranscribeInput,
  deps?: WhisperDeps
): Promise<WhisperTranscribeResponse> {
  if (input.audioBytes.byteLength === 0) {
    throw new AppError(400, "EMPTY_AUDIO", "Recorded audio clip was empty.");
  }
  if (input.audioBytes.byteLength > MAX_VOICE_BYTES) {
    throw new AppError(413, "AUDIO_TOO_LARGE", "Audio clip exceeds the 1 MB limit.");
  }

  const baseMime = normalizeAudioMimeType(input.mimeType);
  if (!ALLOWED_VOICE_MIME_TYPES.has(baseMime)) {
    throw new AppError(400, "UNSUPPORTED_AUDIO_TYPE", "Unsupported audio format.");
  }

  if (
    typeof input.clientDurationMs === "number" &&
    Number.isFinite(input.clientDurationMs) &&
    input.clientDurationMs > MAX_VOICE_SECONDS * 1000 + 500
  ) {
    throw new AppError(400, "AUDIO_TOO_LONG", "Audio clip must be 20 seconds or shorter.");
  }

  const wavSeconds = checkWavDurationSeconds(input.audioBytes, baseMime);
  if (wavSeconds !== null && wavSeconds > MAX_VOICE_SECONDS + 0.5) {
    throw new AppError(400, "AUDIO_TOO_LONG", "Audio clip must be 20 seconds or shorter.");
  }

  const languageHintMode = normalizeWhisperLanguage(input.languageHint);
  const ext = MIME_TO_EXT[baseMime] ?? "webm";
  const fileName = `voice.${ext}`;

  let rawText = "";
  let upstreamDuration: number | undefined;
  let upstreamLanguage: string | undefined =
    languageHintMode === "auto" ? undefined : languageHintMode;
  let provider: "groq-whisper" | "mock-whisper" = "groq-whisper";

  if (deps?.transcriber) {
    const res = await deps.transcriber({
      audioBytes: input.audioBytes,
      mimeType: baseMime,
      fileName,
      language: languageHintMode,
      prompt: VOICE_WHISPER_PROMPT,
    });
    rawText = res.text;
    upstreamDuration = res.duration;
    if (res.language) upstreamLanguage = res.language;
  } else if (isMockLlmEnabled()) {
    provider = "mock-whisper";
    rawText =
      languageHintMode === "hi" ? "मुझे spicy veg biryani चाहिए 300 के अंदर" : "spicy veg under 300";
    upstreamDuration = 3;
  } else {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      throw new AppError(
        503,
        "VOICE_NOT_CONFIGURED",
        "Server voice transcription is not configured. Falling back to browser voice."
      );
    }

    const form = new FormData();
    const copy = new Uint8Array(input.audioBytes.byteLength);
    copy.set(input.audioBytes);
    form.append("file", new File([copy], fileName, { type: baseMime }));
    form.append("model", GROQ_WHISPER_MODEL);
    if (languageHintMode !== "auto") {
      form.append("language", languageHintMode);
    }
    form.append("prompt", VOICE_WHISPER_PROMPT);
    form.append("response_format", "verbose_json");
    form.append("temperature", "0");

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(GROQ_TRANSCRIPTION_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new AppError(
        502,
        "VOICE_UPSTREAM_TIMEOUT",
        "Groq transcription timed out. Falling back to browser voice."
      );
    }

    if (upstreamRes.status === 429) {
      throw new AppError(
        429,
        "VOICE_UPSTREAM_RATE_LIMITED",
        "Groq voice quota is temporarily busy. Falling back to browser voice."
      );
    }

    if (!upstreamRes.ok) {
      throw new AppError(
        502,
        "VOICE_TRANSCRIPTION_FAILED",
        "Could not transcribe audio right now. Falling back to browser voice."
      );
    }

    const payload = (await upstreamRes.json()) as {
      text?: unknown;
      duration?: unknown;
      language?: unknown;
    };
    rawText = typeof payload.text === "string" ? payload.text : "";
    upstreamDuration = typeof payload.duration === "number" ? payload.duration : undefined;
    upstreamLanguage = typeof payload.language === "string" ? payload.language : upstreamLanguage;
  }

  if (typeof upstreamDuration === "number" && upstreamDuration > MAX_VOICE_SECONDS + 0.5) {
    throw new AppError(400, "AUDIO_TOO_LONG", "Audio clip must be 20 seconds or shorter.");
  }

  const normalized = transliterateDevanagariToRoman(rawText);
  if (!normalized.text) {
    throw new AppError(
      422,
      "NO_SPEECH_DETECTED",
      "Could not hear clear speech. Please try again or type your message."
    );
  }

  const detectedLang = detectSpeechLanguage(
    normalized.transliterated ? rawText : normalized.text,
    upstreamLanguage
  );

  return {
    transcript: normalized.text,
    language: detectedLang === "hi-IN" ? "hi" : "en",
    detected_lang: detectedLang,
    provider,
    model: GROQ_WHISPER_MODEL,
    transliterated: normalized.transliterated,
  };
}
