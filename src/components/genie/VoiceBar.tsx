"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AUTO_SEND_DELAY_MS,
  detectSpeechSupport,
  VOICE_PRIVACY_NOTE,
  VoiceAutoSendController,
  type SpeechLang,
} from "@/lib/voice";

interface BrowserSpeechResultEvent {
  results: ArrayLike<{
    isFinal: boolean;
    0?: { transcript?: string };
  }>;
}

interface BrowserSpeechErrorEvent {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: BrowserSpeechResultEvent) => void) | null;
  onerror: ((ev: BrowserSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecCtor = new () => BrowserSpeechRecognition;

interface VoiceBarProps {
  lang: SpeechLang;
  onChangeLang: (lang: SpeechLang) => void;
  speakReplies: boolean;
  onToggleSpeakReplies: () => void;
  disabled?: boolean;
  onTranscriptText: (text: string) => void;
  onCommitSend: (text: string) => void;
  registerCancelRef?: (cancelFn: () => void) => void;
}

const subscribeNoop = () => () => {};

export function VoiceBar({
  lang,
  onChangeLang,
  speakReplies,
  onToggleSpeakReplies,
  disabled,
  onTranscriptText,
  onCommitSend,
  registerCancelRef,
}: VoiceBarProps) {
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
  const support = mounted ? detectSpeechSupport() : null;

  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);

  const recRef = useRef<BrowserSpeechRecognition | null>(null);
  const sendRef = useRef(onCommitSend);
  const inputRef = useRef(onTranscriptText);

  useEffect(() => {
    sendRef.current = onCommitSend;
    inputRef.current = onTranscriptText;
  }, [onCommitSend, onTranscriptText]);

  const autoSendRef = useRef<VoiceAutoSendController | null>(null);

  useEffect(() => {
    const controller = new VoiceAutoSendController(
      {
        onPendingChange: (next) => setPendingText(next),
        onSend: (text) => sendRef.current(text),
      },
      AUTO_SEND_DELAY_MS
    );
    autoSendRef.current = controller;
    registerCancelRef?.(() => controller.cancel());

    return () => {
      controller.cancel();
      autoSendRef.current = null;
      try {
        recRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
    };
  }, [registerCancelRef]);

  function toggleListening() {
    if (!support?.recognitionSupported || disabled) return;

    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }

    setVoiceError(null);
    autoSendRef.current?.cancel();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1];
      const raw = last?.[0]?.transcript ?? "";
      const isFinal = Boolean(last?.isFinal);
      const cleaned = autoSendRef.current?.handleTranscript(raw, isFinal) ?? raw.trim();
      if (cleaned) {
        inputRef.current(cleaned);
      }
    };

    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setVoiceError("Microphone permission denied. Allow mic access or type your message.");
      } else if (ev.error && ev.error !== "aborted" && ev.error !== "no-speech") {
        setVoiceError(`Voice input stopped (${ev.error}). You can keep typing.`);
      }
    };

    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };

    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError("Could not start microphone right now. Typing still works.");
    }
  }

  return (
    <div className="space-y-1.5 border-t border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-600">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!support?.recognitionSupported || disabled}
            onClick={toggleListening}
            aria-pressed={listening}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              listening
                ? "border-rose-400 bg-rose-50 text-rose-800"
                : "border-slate-300 bg-white text-slate-700 hover:border-teal-700 hover:text-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-2 w-2 rounded-full ${
                listening ? "animate-pulse bg-rose-600" : "bg-teal-700"
              }`}
            />
            {listening ? "Listening... Tap to stop" : "Voice mic"}
          </button>

          <div
            role="group"
            aria-label="Voice language"
            className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white"
          >
            {(
              [
                { code: "en-IN", label: "en-IN" },
                { code: "hi-IN", label: "hi-IN" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => onChangeLang(opt.code)}
                aria-pressed={lang === opt.code}
                className={`px-2 py-0.5 text-[11px] font-medium ${
                  lang === opt.code ? "bg-teal-700 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={support ? !support.synthesisSupported : false}
            onClick={onToggleSpeakReplies}
            aria-pressed={speakReplies}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              speakReplies
                ? "border-teal-700 bg-teal-50 text-teal-800"
                : "border-slate-300 bg-white text-slate-600 hover:border-teal-700 disabled:opacity-50"
            }`}
          >
            Speak replies: {speakReplies ? "On" : "Off"}
          </button>
        </div>

        <span className="text-[11px] text-slate-500">English · Hinglish · हिंदी</span>
      </div>

      {pendingText && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-xs text-teal-900"
        >
          <span>Sending voice text in 1.5s: &ldquo;{pendingText}&rdquo;</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => autoSendRef.current?.cancel()}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => autoSendRef.current?.sendNow()}
              className="rounded bg-teal-700 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-teal-800"
            >
              Send now
            </button>
          </div>
        </div>
      )}

      {support?.unsupportedMessage && (
        <p className="text-amber-800">{support.unsupportedMessage}</p>
      )}
      {voiceError && <p className="text-rose-700">{voiceError}</p>}
      <p className="text-[10px] text-slate-500">{VOICE_PRIVACY_NOTE}</p>
    </div>
  );
}
