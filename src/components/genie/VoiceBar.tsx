"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AUTO_SEND_DELAY_MS,
  combineSpeechResults,
  detectSpeechLanguage,
  detectSpeechSupport,
  MAX_VOICE_BYTES,
  MAX_VOICE_SECONDS,
  pickSupportedRecorderMimeType,
  resolveVoiceInputMode,
  shouldFallbackFromWhisper,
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

const SILENCE_FINISH_MS = 1800;

interface VoiceBarProps {
  onDetectedLang?: (lang: SpeechLang) => void;
  speakReplies: boolean;
  onToggleSpeakReplies: () => void;
  disabled?: boolean;
  onTranscriptText: (text: string) => void;
  onCommitSend: (text: string) => void;
  registerCancelRef?: (cancelFn: () => void) => void;
}

const subscribeNoop = () => () => {};

export function VoiceBar({
  onDetectedLang,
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

  const [whisperDisabled, setWhisperDisabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [countdownSec, setCountdownSec] = useState<number>(Math.round(AUTO_SEND_DELAY_MS / 1000));

  const recRef = useRef<BrowserSpeechRecognition | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const maxDurationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordStartedAtRef = useRef<number>(0);

  const sendRef = useRef(onCommitSend);
  const inputRef = useRef(onTranscriptText);
  const detectedLangCbRef = useRef(onDetectedLang);
  const registerCancelCbRef = useRef(registerCancelRef);
  const capturedTranscriptRef = useRef("");
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committedSessionRef = useRef(false);

  useEffect(() => {
    sendRef.current = onCommitSend;
    inputRef.current = onTranscriptText;
    detectedLangCbRef.current = onDetectedLang;
    registerCancelCbRef.current = registerCancelRef;
  }, [onCommitSend, onTranscriptText, onDetectedLang, registerCancelRef]);

  useEffect(() => {
    if (!pendingText) return;
    const timer = setInterval(() => {
      setCountdownSec((prev) => Math.max(1, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [pendingText]);

  const autoSendRef = useRef<VoiceAutoSendController | null>(null);

  function clearSilenceTimer() {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }

  function clearMaxDurationTimer() {
    if (maxDurationTimerRef.current) {
      clearTimeout(maxDurationTimerRef.current);
      maxDurationTimerRef.current = null;
    }
  }

  function stopMediaTracks() {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
  }

  function finishBrowserSpeechSession() {
    clearSilenceTimer();
    const rec = recRef.current;
    recRef.current = null;
    setListening(false);
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore already-stopped recognition
      }
    }
    if (committedSessionRef.current) return;
    committedSessionRef.current = true;
    const text = capturedTranscriptRef.current.trim();
    if (text) {
      detectedLangCbRef.current?.(detectSpeechLanguage(text));
      inputRef.current(text);
      autoSendRef.current?.handleTranscript(text, true);
    }
  }

  function stopWhisperRecording() {
    clearMaxDurationTimer();
    const rec = recorderRef.current;
    recorderRef.current = null;
    setListening(false);
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        stopMediaTracks();
      }
    } else {
      stopMediaTracks();
    }
  }

  useEffect(() => {
    const controller = new VoiceAutoSendController(
      {
        onPendingChange: (next) => {
          if (next) {
            setCountdownSec(Math.round(AUTO_SEND_DELAY_MS / 1000));
          }
          setPendingText(next);
        },
        onSend: (text) => sendRef.current(text),
      },
      AUTO_SEND_DELAY_MS
    );
    autoSendRef.current = controller;
    registerCancelCbRef.current?.(() => controller.cancel());

    return () => {
      clearSilenceTimer();
      clearMaxDurationTimer();
      controller.cancel();
      autoSendRef.current = null;
      try {
        recRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
      try {
        if (recorderRef.current && recorderRef.current.state !== "inactive") {
          recorderRef.current.stop();
        }
      } catch {
        // Ignore cleanup stop errors
      }
      stopMediaTracks();
    };
  }, []);

  const activeMode = support
    ? resolveVoiceInputMode({
        mediaRecorderSupported: support.mediaRecorderSupported,
        whisperDisabled,
        speechRecognitionSupported: support.recognitionSupported,
      })
    : "typing";

  function fallbackFromWhisper(reasonMessage: string) {
    setWhisperDisabled(true);
    if (support?.recognitionSupported) {
      setVoiceStatus(`${reasonMessage} Switched to browser voice — tap mic again to speak.`);
    } else {
      setVoiceError(`${reasonMessage} Browser voice is unavailable here; you can keep typing.`);
    }
  }

  async function uploadToWhisper(blob: Blob, durationMs: number) {
    if (blob.size <= 0) {
      setVoiceError("Recording was empty. Please tap the mic and speak clearly.");
      return;
    }
    if (blob.size > MAX_VOICE_BYTES) {
      setVoiceError("Recording exceeded the 1 MB limit. Try a shorter clip or type.");
      return;
    }

    setTranscribing(true);
    try {
      const form = new FormData();
      const mime = blob.type || "audio/webm";
      const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
      form.append("audio", blob, `voice.${ext}`);
      form.append("lang", "auto");
      form.append("duration_ms", String(Math.round(durationMs)));

      const res = await fetch("/api/voice/transcribe", {
        method: "POST",
        body: form,
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { transcript?: string; detected_lang?: SpeechLang; language?: string };
        error?: { code?: string; message?: string };
      };

      if (!res.ok || !json.data?.transcript) {
        const code = json.error?.code;
        if (shouldFallbackFromWhisper(res.status, code)) {
          fallbackFromWhisper(
            res.status === 429
              ? "Server voice limit reached."
              : "Server voice transcription is unavailable."
          );
          return;
        }
        setVoiceError(
          json.error?.message ?? "Could not transcribe that clip. Try again or keep typing."
        );
        return;
      }

      const transcript = json.data.transcript.trim();
      if (transcript) {
        const detected =
          json.data.detected_lang ?? detectSpeechLanguage(transcript, json.data.language);
        detectedLangCbRef.current?.(detected);
        inputRef.current(transcript);
        autoSendRef.current?.handleTranscript(transcript, true);
      }
    } catch {
      fallbackFromWhisper("Could not reach server voice transcription.");
    } finally {
      setTranscribing(false);
    }
  }

  async function startWhisperRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      fallbackFromWhisper("Audio recording is unsupported in this browser.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setVoiceError("Microphone permission denied. Allow mic access or type your message.");
        return;
      }
      fallbackFromWhisper("Could not start audio recorder.");
      return;
    }

    const chosenMime = pickSupportedRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
    } catch {
      for (const track of stream.getTracks()) track.stop();
      fallbackFromWhisper("Audio recording format is unsupported.");
      return;
    }

    streamRef.current = stream;
    recorderRef.current = recorder;
    chunksRef.current = [];
    recordStartedAtRef.current = Date.now();

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onerror = () => {
      clearMaxDurationTimer();
      setListening(false);
      recorderRef.current = null;
      stopMediaTracks();
      fallbackFromWhisper("Audio recording failed.");
    };

    recorder.onstop = () => {
      clearMaxDurationTimer();
      setListening(false);
      recorderRef.current = null;
      stopMediaTracks();
      const elapsedMs = Math.max(100, Date.now() - recordStartedAtRef.current);
      const mime = recorder.mimeType || chosenMime || "audio/webm";
      const blob = new Blob(chunksRef.current, { type: mime });
      chunksRef.current = [];
      void uploadToWhisper(blob, elapsedMs);
    };

    try {
      recorder.start();
      setListening(true);
      maxDurationTimerRef.current = setTimeout(() => {
        stopWhisperRecording();
      }, MAX_VOICE_SECONDS * 1000);
    } catch {
      clearMaxDurationTimer();
      recorderRef.current = null;
      stopMediaTracks();
      fallbackFromWhisper("Could not start audio recording.");
    }
  }

  function startBrowserSpeechRecognition() {
    if (!support?.recognitionSupported) return;

    clearSilenceTimer();
    capturedTranscriptRef.current = "";
    committedSessionRef.current = false;

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;

    rec.onresult = (ev) => {
      clearSilenceTimer();
      const { text, allFinal } = combineSpeechResults(ev.results);
      if (text) {
        capturedTranscriptRef.current = text;
        inputRef.current(text);
      }
      // Wait for a full silence gap after final speech so mid-sentence pauses never cut off.
      if (allFinal && text) {
        silenceTimerRef.current = setTimeout(() => {
          finishBrowserSpeechSession();
        }, SILENCE_FINISH_MS);
      }
    };

    rec.onerror = (ev) => {
      clearSilenceTimer();
      setListening(false);
      recRef.current = null;
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setVoiceError("Microphone permission denied. Allow mic access or type your message.");
      } else if (ev.error && ev.error !== "aborted" && ev.error !== "no-speech") {
        setVoiceError(`Voice input stopped (${ev.error}). You can keep typing.`);
      }
    };

    rec.onend = () => {
      clearSilenceTimer();
      setListening(false);
      recRef.current = null;
      if (!committedSessionRef.current) {
        committedSessionRef.current = true;
        const text = capturedTranscriptRef.current.trim();
        if (text) {
          detectedLangCbRef.current?.(detectSpeechLanguage(text));
          inputRef.current(text);
          autoSendRef.current?.handleTranscript(text, true);
        }
      }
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

  function toggleListening() {
    if (disabled || transcribing || activeMode === "typing") return;

    if (listening) {
      if (recorderRef.current) {
        stopWhisperRecording();
      } else if (recRef.current) {
        finishBrowserSpeechSession();
      }
      return;
    }

    setVoiceError(null);
    setVoiceStatus(null);
    autoSendRef.current?.cancel();

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    if (activeMode === "whisper") {
      void startWhisperRecording();
    } else if (activeMode === "browser") {
      startBrowserSpeechRecognition();
    }
  }

  const micDisabled = disabled || transcribing || activeMode === "typing";

  return (
    <div className="space-y-1.5 border-t-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-2 text-[11px] text-[#4E3B30]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={micDisabled}
            onClick={toggleListening}
            aria-pressed={listening}
            className={`ed-mono inline-flex items-center gap-1.5 rounded-full border border-[#2A1E17] px-2.5 py-1 text-xs font-bold transition ${
              listening
                ? "bg-[#DC2F24] text-white"
                : "bg-white text-[#2A1E17] hover:bg-[#F9C623] disabled:cursor-not-allowed disabled:opacity-50"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-2 w-2 rounded-full ${
                listening ? "animate-pulse bg-white" : "bg-[#3FA688] ring-1 ring-[#2A1E17]"
              }`}
            />
            {transcribing
              ? "Transcribing..."
              : listening
                ? "Listening... Tap to stop"
                : activeMode === "browser"
                  ? "Voice mic (Browser)"
                  : "Voice mic"}
          </button>

          <button
            type="button"
            disabled={support ? !support.synthesisSupported : false}
            onClick={onToggleSpeakReplies}
            aria-pressed={speakReplies}
            className={`ed-mono rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[11px] font-bold ${
              speakReplies
                ? "bg-[#3FA688] text-[#10261F]"
                : "bg-white text-[#2A1E17] hover:bg-[#F9C623] disabled:opacity-50"
            }`}
          >
            Speak replies: {speakReplies ? "On" : "Off"}
          </button>
        </div>

        <span className="ed-mono text-[11px] font-medium text-[#4E3B30]">
          Auto-detect: English · Hindi
        </span>
      </div>

      {pendingText && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#2A1E17] bg-[#F9C623] px-2.5 py-1.5 text-xs font-bold text-[#2A1E17]"
        >
          <span>
            Sending voice text in {countdownSec}s: &ldquo;{pendingText}&rdquo;
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => autoSendRef.current?.cancel()}
              className="rounded-full border border-[#2A1E17] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#2A1E17] hover:bg-[#FAF5E6]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => autoSendRef.current?.sendNow()}
              className="rounded-full border border-[#2A1E17] bg-[#2A1E17] px-2.5 py-0.5 text-[11px] font-bold text-[#FAF5E6]"
            >
              Send now
            </button>
          </div>
        </div>
      )}

      {voiceStatus && <p className="font-medium text-[#9E1C14]">{voiceStatus}</p>}
      {support?.unsupportedMessage && !voiceError && (
        <p className="font-medium text-[#9E1C14]">{support.unsupportedMessage}</p>
      )}
      {voiceError && <p className="font-bold text-[#B62219]">{voiceError}</p>}
      <p className="text-[10px] text-[#4E3B30]">{VOICE_PRIVACY_NOTE}</p>
    </div>
  );
}
