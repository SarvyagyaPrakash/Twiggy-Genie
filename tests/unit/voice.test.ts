import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_SEND_DELAY_MS,
  combineSpeechResults,
  detectSpeechSupport,
  pickPreferredVoice,
  summarizeReplyForSpeech,
  VoiceAutoSendController,
} from "@/lib/voice";

describe("unit: voice input/output pure helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports friendly unsupported message when SpeechRecognition is missing (Firefox)", () => {
    const support = detectSpeechSupport({});
    expect(support.recognitionSupported).toBe(false);
    expect(support.synthesisSupported).toBe(false);
    expect(support.unsupportedMessage).toMatch(/Firefox/i);

    const webkitSupport = detectSpeechSupport({
      webkitSpeechRecognition: function FakeRec() {},
      speechSynthesis: {},
      SpeechSynthesisUtterance: function FakeUtter() {},
    });
    expect(webkitSupport.recognitionSupported).toBe(true);
    expect(webkitSupport.synthesisSupported).toBe(true);
    expect(webkitSupport.unsupportedMessage).toBeNull();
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

  it("enforces interim text -> 1.5s visible countdown -> cancelable auto-send", () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    const pendingHistory: Array<string | null> = [];

    const controller = new VoiceAutoSendController({
      onPendingChange: (p) => pendingHistory.push(p),
      onSend: (txt) => sent.push(txt),
    });

    // Interim transcript does not schedule send
    controller.handleTranscript("spicy veg", false);
    vi.advanceTimersByTime(3000);
    expect(sent).toEqual([]);
    expect(controller.isPending()).toBe(false);

    // Final transcript schedules auto-send after 1.5s, allowing cancel before deadline
    controller.handleTranscript("spicy veg under 300", true);
    expect(controller.isPending()).toBe(true);
    expect(pendingHistory.at(-1)).toBe("spicy veg under 300");

    vi.advanceTimersByTime(AUTO_SEND_DELAY_MS - 100);
    expect(sent).toEqual([]);
    controller.cancel();
    expect(controller.isPending()).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([]);

    // Uncancelled final transcript fires once at 1.5s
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
