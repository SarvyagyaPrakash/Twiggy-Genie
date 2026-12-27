import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_SEND_DELAY_MS,
  combineSpeechResults,
  detectSpeechLanguage,
  detectSpeechSupport,
  pickPreferredVoice,
  pickSupportedRecorderMimeType,
  resolveVoiceInputMode,
  shouldFallbackFromWhisper,
  summarizeReplyForSpeech,
  VOICE_PRIVACY_NOTE,
  VoiceAutoSendController,
} from "@/lib/voice";
import {
  MAX_VOICE_BYTES,
  transcribeAudioWithGroq,
  transliterateDevanagariToRoman,
} from "@/server/services/voice";

function makeWavHeader(durationSeconds: number, sampleRate = 8000): Uint8Array {
  const byteRate = sampleRate * 2;
  const dataSize = Math.round(durationSeconds * byteRate);
  const buf = new Uint8Array(44);
  const view = new DataView(buf.buffer);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  view.setUint32(4, 36 + dataSize, true);
  buf.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  buf.set([0x66, 0x6d, 0x74, 0x20], 12); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  buf.set([0x64, 0x61, 0x74, 0x61], 36); // data
  view.setUint32(40, dataSize, true);
  return buf;
}

describe("unit: voice input/output, Whisper fallback, and limits", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports friendly unsupported message when both MediaRecorder and SpeechRecognition are missing", () => {
    const support = detectSpeechSupport({}, {});
    expect(support.mediaRecorderSupported).toBe(false);
    expect(support.recognitionSupported).toBe(false);
    expect(support.synthesisSupported).toBe(false);
    expect(support.unsupportedMessage).toMatch(/not supported/i);

    const webkitSupport = detectSpeechSupport(
      {
        webkitSpeechRecognition: function FakeRec() {},
        speechSynthesis: {},
        SpeechSynthesisUtterance: function FakeUtter() {},
      },
      {}
    );
    expect(webkitSupport.recognitionSupported).toBe(true);
    expect(webkitSupport.synthesisSupported).toBe(true);
    expect(webkitSupport.unsupportedMessage).toBeNull();
  });

  it("picks MediaRecorder mime type for Chrome, Safari (mp4), and Firefox", () => {
    expect(
      pickSupportedRecorderMimeType({
        isTypeSupported: (m) => m.startsWith("audio/webm"),
      })
    ).toBe("audio/webm;codecs=opus");

    expect(
      pickSupportedRecorderMimeType({
        isTypeSupported: (m) => m === "audio/mp4",
      })
    ).toBe("audio/mp4");

    expect(
      pickSupportedRecorderMimeType({
        isTypeSupported: (m) => m === "audio/ogg;codecs=opus",
      })
    ).toBe("audio/ogg;codecs=opus");

    expect(
      pickSupportedRecorderMimeType({
        isTypeSupported: () => false,
      })
    ).toBeNull();
  });

  it("enforces fallback order: Whisper -> browser SpeechRecognition -> typing", () => {
    expect(
      resolveVoiceInputMode({
        mediaRecorderSupported: true,
        whisperDisabled: false,
        speechRecognitionSupported: true,
      })
    ).toBe("whisper");

    expect(
      resolveVoiceInputMode({
        mediaRecorderSupported: true,
        whisperDisabled: true,
        speechRecognitionSupported: true,
      })
    ).toBe("browser");

    expect(
      resolveVoiceInputMode({
        mediaRecorderSupported: false,
        whisperDisabled: false,
        speechRecognitionSupported: true,
      })
    ).toBe("browser");

    expect(
      resolveVoiceInputMode({
        mediaRecorderSupported: true,
        whisperDisabled: true,
        speechRecognitionSupported: false,
      })
    ).toBe("typing");

    expect(shouldFallbackFromWhisper(429, "RATE_LIMITED")).toBe(true);
    expect(shouldFallbackFromWhisper(503, "VOICE_NOT_CONFIGURED")).toBe(true);
    expect(shouldFallbackFromWhisper(502, "VOICE_TRANSCRIPTION_FAILED")).toBe(true);
    expect(shouldFallbackFromWhisper(0)).toBe(true);
    expect(shouldFallbackFromWhisper(400, "EMPTY_AUDIO")).toBe(false);
    expect(VOICE_PRIVACY_NOTE).toMatch(/Groq/i);
    expect(VOICE_PRIVACY_NOTE).toMatch(/never stored/i);
  });

  it("transliterates Devanagari Hindi Whisper output to Roman Hinglish", () => {
    const mixed = transliterateDevanagariToRoman("मुझे spicy veg biryani चाहिए 300 के अंदर");
    expect(mixed.transliterated).toBe(true);
    expect(mixed.text).toBe("mujhe spicy veg biryani chahiye 300 ke andar");

    expect(transliterateDevanagariToRoman("हाँ कर दो").text).toBe("haan kar do");
    expect(transliterateDevanagariToRoman("नहीं रहने दो").text).toBe("nahi rehne do");
    expect(transliterateDevanagariToRoman("गुलाब जामुन").text).toBe("gulab jamun");

    const english = transliterateDevanagariToRoman("spicy veg under 300");
    expect(english).toEqual({ text: "spicy veg under 300", transliterated: false });
  });

  it("validates 1 MB size, 20s duration, mime types, and normalizes mock transcriber output", async () => {
    const smallAudio = new Uint8Array([1, 2, 3, 4]);
    let seenPrompt = "";
    let seenLang = "";

    const ok = await transcribeAudioWithGroq(
      {
        audioBytes: smallAudio,
        mimeType: "audio/mp4;codecs=mp4a.40.2",
        languageHint: "hi-IN",
        clientDurationMs: 4200,
      },
      {
        transcriber: async (params) => {
          seenPrompt = params.prompt;
          seenLang = params.language;
          return { text: "मुझे पनीर टिक्का चाहिए", duration: 4.2 };
        },
      }
    );

    expect(seenLang).toBe("hi");
    expect(seenPrompt).toContain("biryani");
    expect(ok.transcript).toBe("mujhe paneer tikka chahiye");
    expect(ok.transliterated).toBe(true);

    await expect(
      transcribeAudioWithGroq(
        {
          audioBytes: new Uint8Array(MAX_VOICE_BYTES + 1),
          mimeType: "audio/webm",
        },
        { transcriber: async () => ({ text: "unused" }) }
      )
    ).rejects.toMatchObject({ status: 413, code: "AUDIO_TOO_LARGE" });

    await expect(
      transcribeAudioWithGroq(
        {
          audioBytes: smallAudio,
          mimeType: "text/plain",
        },
        { transcriber: async () => ({ text: "unused" }) }
      )
    ).rejects.toMatchObject({ status: 400, code: "UNSUPPORTED_AUDIO_TYPE" });

    await expect(
      transcribeAudioWithGroq(
        {
          audioBytes: makeWavHeader(25),
          mimeType: "audio/wav",
        },
        { transcriber: async () => ({ text: "unused" }) }
      )
    ).rejects.toMatchObject({ status: 400, code: "AUDIO_TOO_LONG" });

    await expect(
      transcribeAudioWithGroq(
        {
          audioBytes: smallAudio,
          mimeType: "audio/webm",
        },
        { transcriber: async () => ({ text: "too long", duration: 24 }) }
      )
    ).rejects.toMatchObject({ status: 400, code: "AUDIO_TOO_LONG" });
  });

  it("picks exact en-IN / hi-IN voice or falls back to base language", () => {
    const voices = [
      { lang: "en-US", name: "US" },
      { lang: "en-IN", name: "IN English" },
      { lang: "hi-IN", name: "Hindi" },
    ];
    expect(pickPreferredVoice(voices, "en-IN")?.name).toBe("IN English");
    expect(pickPreferredVoice(voices, "hi-IN")?.name).toBe("Hindi");
    expect(pickPreferredVoice([{ lang: "hi_IN", name: "HindiUnderscore" }], "hi-IN")?.name).toBe(
      "HindiUnderscore"
    );
    expect(pickPreferredVoice([{ lang: "fr-FR", name: "French" }], "hi-IN")).toBeNull();
  });

  it("shortens long replies and strips markdown and UUIDs for speech synthesis", () => {
    const text =
      "**Preview ready!** Order `123e4567-e89b-12d3-a456-426614174000` has Masala Dosa for ₹240. ETA is 25 minutes. " +
      "All dietary, allergen, and budget checks passed on the server cleanly and you can click Confirm whenever ready.";
    const spoken = summarizeReplyForSpeech(text, 120);
    expect(spoken).not.toContain("**");
    expect(spoken).not.toContain("123e4567-e89b-12d3-a456-426614174000");
    expect(spoken.length).toBeLessThanOrEqual(123);
  });

  it("auto-detects English vs Hindi/Hinglish and waits 8 seconds before auto-sending", async () => {
    expect(AUTO_SEND_DELAY_MS).toBe(8000);
    expect(detectSpeechLanguage("Order spicy veg under 300")).toBe("en-IN");
    expect(detectSpeechLanguage("mujhe spicy veg biryani chahiye 300 ke andar")).toBe("hi-IN");
    expect(detectSpeechLanguage("मुझे पनीर टिक्का चाहिए")).toBe("hi-IN");
    expect(detectSpeechLanguage("haan kar do")).toBe("hi-IN");

    let seenAutoLang = "";
    const autoRes = await transcribeAudioWithGroq(
      {
        audioBytes: new Uint8Array([1, 2, 3, 4]),
        mimeType: "audio/webm",
        languageHint: "auto",
      },
      {
        transcriber: async (params) => {
          seenAutoLang = params.language;
          return { text: "Order paneer dosa", duration: 2.1, language: "english" };
        },
      }
    );
    expect(seenAutoLang).toBe("auto");
    expect(autoRes.detected_lang).toBe("en-IN");
    expect(autoRes.language).toBe("en");
  });

  it("enforces interim text -> 8s visible countdown -> cancelable auto-send", () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    const pendingHistory: Array<string | null> = [];

    const controller = new VoiceAutoSendController({
      onPendingChange: (p) => pendingHistory.push(p),
      onSend: (txt) => sent.push(txt),
    });

    controller.handleTranscript("spicy veg", false);
    vi.advanceTimersByTime(3000);
    expect(sent).toEqual([]);
    expect(controller.isPending()).toBe(false);

    controller.handleTranscript("spicy veg under 300", true);
    expect(controller.isPending()).toBe(true);
    expect(pendingHistory.at(-1)).toBe("spicy veg under 300");

    vi.advanceTimersByTime(AUTO_SEND_DELAY_MS - 100);
    expect(sent).toEqual([]);
    controller.cancel();
    expect(controller.isPending()).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([]);

    controller.handleTranscript("haan kar do", true);
    vi.advanceTimersByTime(AUTO_SEND_DELAY_MS);
    expect(sent).toEqual(["haan kar do"]);
    expect(controller.isPending()).toBe(false);
  });

  it("merges multi-segment continuous speech results cleanly", () => {
    const partial = combineSpeechResults([
      { isFinal: true, 0: { transcript: "Order something spicy" } },
      { isFinal: false, 0: { transcript: "under 300" } },
    ]);
    expect(partial).toEqual({ text: "Order something spicy under 300", allFinal: false });

    const done = combineSpeechResults([
      { isFinal: true, 0: { transcript: "Order something spicy" } },
      { isFinal: true, 0: { transcript: "under 300, no peanuts" } },
    ]);
    expect(done).toEqual({ text: "Order something spicy under 300, no peanuts", allFinal: true });
  });
});
