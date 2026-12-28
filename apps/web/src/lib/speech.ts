"use client";

import { useEffect, useRef, useState } from "react";

import { useHydrated } from "./use-today";

/** The little of the Web Speech API used here; TypeScript's DOM types don't have it. */
type Result = { readonly isFinal: boolean; readonly 0: { readonly transcript: string } };
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const recognizer = () => {
  const w = window as unknown as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** Speech as quick add reads it: "7 p.m." is "7pm", and no full stop at the end. */
export function tidySpeech(text: string): string {
  return text
    .replace(/\b(\d{1,2}(?::\d{2})?)\s*([ap])\.?\s?m\b\.?/gi, (_, time: string, half: string) => `${time}${half.toLowerCase()}m`)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.।]$/, "");
}

export function speechError(code: string): string | null {
  if (code === "aborted") return null;
  if (code === "no-speech") return "Didn’t hear anything. Try again.";
  if (code === "not-allowed" || code === "service-not-allowed") return "Allow the microphone for this site in your browser’s settings.";
  if (code === "network") return "Voice typing needs an internet connection.";
  return "Voice typing didn’t work here. You can still type.";
}

/** Voice typing with the browser's own speech recognition; `supported` is false where there is none. */
export function useSpeech(onText: (text: string) => void, onError: (message: string) => void) {
  const hydrated = useHydrated();
  const [listening, setListening] = useState(false);
  const active = useRef<Recognition | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  const start = () => {
    const Recognizer = recognizer();
    if (!Recognizer || active.current) return;
    const rec = new Recognizer();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.onresult = (event) => onText(tidySpeech(Array.from(event.results, (r) => r[0].transcript).join(" ")));
    rec.onerror = (event) => {
      const message = speechError(event.error);
      if (message) onError(message);
    };
    rec.onend = () => {
      active.current = null;
      setListening(false);
    };
    active.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      active.current = null;
      onError("Voice typing didn’t work here. You can still type.");
    }
  };

  return { supported: hydrated && recognizer() !== undefined, listening, start, stop: () => active.current?.stop() };
}
