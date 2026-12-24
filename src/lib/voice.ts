export type SpeechLang = "en-IN" | "hi-IN";

export const AUTO_SEND_DELAY_MS = 1500;

export const VOICE_PRIVACY_NOTE =
  "Your browser may send voice audio to its speech provider (such as Google in Chrome). Twiggy Genie never stores audio.";

export interface SpeechSupportInfo {
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  unsupportedMessage: string | null;
}

export interface VoiceDescriptor {
  lang: string;
  name?: string;
}

/** Detect browser Web Speech API capabilities without throwing in SSR or Firefox. */
export function detectSpeechSupport(win?: unknown): SpeechSupportInfo {
  const target = (
    win !== undefined ? win : typeof window !== "undefined" ? window : null
  ) as Record<string, unknown> | null;
  if (!target) {
    return {
      recognitionSupported: false,
      synthesisSupported: false,
      unsupportedMessage:
        "Voice input is not supported in this browser (such as Firefox). You can keep typing normally.",
    };
  }
  const hasRec =
    typeof target.SpeechRecognition === "function" ||
    typeof target.webkitSpeechRecognition === "function";
  const hasSynth =
    typeof target.speechSynthesis === "object" &&
    target.speechSynthesis !== null &&
    typeof target.SpeechSynthesisUtterance === "function";

  return {
    recognitionSupported: hasRec,
    synthesisSupported: hasSynth,
    unsupportedMessage: hasRec
      ? null
      : "Voice input is not supported in this browser (such as Firefox). You can keep typing normally.",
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
 * - Final text is displayed for `delayMs` (~1.5s) with an explicit cancel path before sending.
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
