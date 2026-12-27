export type SpeechLang = "en-IN" | "hi-IN";
export type VoiceInputMode = "whisper" | "browser" | "typing";

export const AUTO_SEND_DELAY_MS = 8000;
export const MAX_VOICE_BYTES = 1024 * 1024;
export const MAX_VOICE_SECONDS = 20;

const DEVANAGARI_SCRIPT_RE = /[\u0900-\u097F]/;
const HINGLISH_WORDS_RE =
  /\b(mujhe|chahiye|chahie|kuch|haan|nahi|nahin|theek|thik|kar\s+do|karo|rehne|andar|bina|teekha|meetha|halka|bhej|khana|zyada|kam|badal|ruko|mat|bhai|yaar|kya|kitna|kitne|kaun|aur|ek|teen|chaar|paanch)\b/i;

/** Detect whether a spoken/typed query is Hindi/Hinglish or English. */
export function detectSpeechLanguage(text: string, upstreamLanguage?: string): SpeechLang {
  const clean = text.trim();
  if (DEVANAGARI_SCRIPT_RE.test(clean) || HINGLISH_WORDS_RE.test(clean)) {
    return "hi-IN";
  }
  const upstream = (upstreamLanguage ?? "").trim().toLowerCase();
  if (!clean && (upstream === "hi" || upstream === "hindi")) {
    return "hi-IN";
  }
  // If Whisper reported Hindi on short/mixed phrases that contain Roman Hindi helper words like "do" or "se"
  if (
    (upstream === "hi" || upstream === "hindi") &&
    /\b(do|se|ko|ka|ki|ke|hai|hain|hoon|mein|pe|par)\b/i.test(clean)
  ) {
    return "hi-IN";
  }
  return "en-IN";
}

export const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

export const VOICE_PRIVACY_NOTE =
  "Voice audio is sent to our server and to Groq for transcription (or to your browser's speech provider if falling back), and is never stored.";

export interface SpeechSupportInfo {
  mediaRecorderSupported: boolean;
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  unsupportedMessage: string | null;
}

export interface VoiceDescriptor {
  lang: string;
  name?: string;
}

/** Pick the first MediaRecorder MIME type supported by the current browser (Safari uses mp4). */
export function pickSupportedRecorderMimeType(recorderCtor?: {
  isTypeSupported?: (mimeType: string) => boolean;
}): string | null {
  const target =
    recorderCtor ??
    (typeof MediaRecorder !== "undefined"
      ? (MediaRecorder as unknown as { isTypeSupported?: (mimeType: string) => boolean })
      : undefined);
  if (!target || typeof target.isTypeSupported !== "function") {
    return null;
  }
  for (const mime of RECORDER_MIME_CANDIDATES) {
    if (target.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

/** Decide active input mode in strict priority order: Whisper -> browser SpeechRecognition -> typing. */
export function resolveVoiceInputMode(opts: {
  mediaRecorderSupported: boolean;
  whisperDisabled: boolean;
  speechRecognitionSupported: boolean;
}): VoiceInputMode {
  if (opts.mediaRecorderSupported && !opts.whisperDisabled) {
    return "whisper";
  }
  if (opts.speechRecognitionSupported) {
    return "browser";
  }
  return "typing";
}

export function shouldFallbackFromWhisper(status: number, errorCode?: string): boolean {
  if (status === 429 || status >= 500 || status === 0) return true;
  if (
    errorCode === "RATE_LIMITED" ||
    errorCode === "VOICE_NOT_CONFIGURED" ||
    errorCode === "VOICE_UPSTREAM_RATE_LIMITED" ||
    errorCode === "VOICE_UPSTREAM_TIMEOUT" ||
    errorCode === "VOICE_TRANSCRIPTION_FAILED"
  ) {
    return true;
  }
  return false;
}

/** Detect MediaRecorder + Web Speech API capabilities without throwing in SSR or Firefox. */
export function detectSpeechSupport(win?: unknown, nav?: unknown): SpeechSupportInfo {
  const target = (
    win !== undefined ? win : typeof window !== "undefined" ? window : null
  ) as Record<string, unknown> | null;
  const navTarget = (
    nav !== undefined ? nav : typeof navigator !== "undefined" ? navigator : null
  ) as Record<string, unknown> | null;

  if (!target) {
    return {
      mediaRecorderSupported: false,
      recognitionSupported: false,
      synthesisSupported: false,
      unsupportedMessage:
        "Voice input is not supported in this browser. You can keep typing normally.",
    };
  }

  const mediaDevices = navTarget?.mediaDevices as Record<string, unknown> | undefined;
  const hasRecorder =
    typeof target.MediaRecorder === "function" && typeof mediaDevices?.getUserMedia === "function";
  const hasRec =
    typeof target.SpeechRecognition === "function" ||
    typeof target.webkitSpeechRecognition === "function";
  const hasSynth =
    typeof target.speechSynthesis === "object" &&
    target.speechSynthesis !== null &&
    typeof target.SpeechSynthesisUtterance === "function";

  return {
    mediaRecorderSupported: hasRecorder,
    recognitionSupported: hasRec,
    synthesisSupported: hasSynth,
    unsupportedMessage:
      hasRecorder || hasRec
        ? null
        : "Voice input is not supported in this browser. You can keep typing normally.",
  };
}

/** Pick the closest matching Indian English or Hindi voice, or return null for default. */
export function pickPreferredVoice<T extends VoiceDescriptor>(
  voices: T[],
  lang: SpeechLang
): T | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const target = lang.toLowerCase().replace("_", "-");
  const base = target.split("-")[0];

  const exact = voices.find((v) => v.lang.toLowerCase().replace("_", "-") === target);
  if (exact) return exact;

  const baseMatch = voices.find((v) =>
    v.lang.toLowerCase().replace("_", "-").startsWith(`${base}-`)
  );
  if (baseMatch) return baseMatch;

  return voices.find((v) => v.lang.toLowerCase() === base) ?? null;
}

/** Shorten an assistant reply for speech output so traces and raw IDs are omitted. */
export function summarizeReplyForSpeech(reply: string, maxChars = 220): string {
  const clean = reply
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`#>]/g, "")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean) return "";
  if (clean.length <= maxChars) return clean;

  const cut = clean.slice(0, maxChars);
  const lastPeriod = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("?"), cut.lastIndexOf("!"));
  if (lastPeriod >= Math.floor(maxChars * 0.45)) {
    return cut.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}...`;
}

/** Merge all Web Speech API recognition segments into one clean transcript and final state. */
export function combineSpeechResults(
  results: ArrayLike<{ isFinal?: boolean; 0?: { transcript?: string } }>
): { text: string; allFinal: boolean } {
  const parts: string[] = [];
  let allFinal = results.length > 0;
  for (let i = 0; i < results.length; i += 1) {
    const seg = results[i];
    const t = String(seg?.[0]?.transcript ?? "").trim();
    if (t) parts.push(t);
    if (!seg?.isFinal) allFinal = false;
  }
  return {
    text: parts.join(" ").replace(/\s+/g, " ").trim(),
    allFinal,
  };
}

export interface VoiceAutoSendCallbacks {
  onPendingChange: (pendingText: string | null) => void;
  onSend: (text: string) => void;
}

/**
 * Pure controller enforcing the voice confirmation rule:
 * - Interim text never triggers sending.
 * - Final text is displayed for `delayMs` (8s) with an explicit cancel path before sending.
 */
export class VoiceAutoSendController {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pendingText: string | null = null;

  constructor(
    private readonly callbacks: VoiceAutoSendCallbacks,
    private readonly delayMs = AUTO_SEND_DELAY_MS
  ) {}

  handleTranscript(transcript: string, isFinal: boolean): string {
    const cleaned = transcript.replace(/\s+/g, " ").trim();
    if (!isFinal || !cleaned) {
      return cleaned;
    }
    this.cancel();
    this.pendingText = cleaned;
    this.callbacks.onPendingChange(cleaned);
    this.timer = setTimeout(() => {
      const toSend = this.pendingText;
      this.timer = null;
      this.pendingText = null;
      this.callbacks.onPendingChange(null);
      if (toSend) {
        this.callbacks.onSend(toSend);
      }
    }, this.delayMs);
    return cleaned;
  }

  sendNow(): void {
    const toSend = this.pendingText;
    this.cancel();
    if (toSend) {
      this.callbacks.onSend(toSend);
    }
  }

  cancel(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pendingText !== null) {
      this.pendingText = null;
      this.callbacks.onPendingChange(null);
    }
  }

  isPending(): boolean {
    return this.pendingText !== null;
  }
}
