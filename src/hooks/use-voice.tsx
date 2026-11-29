"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSettings } from "@/hooks/use-settings";
import { cloudTtsAvailable, DEFAULT_GEMINI_VOICE, isGeminiVoice, speakCloud, type CloudSpeech } from "@/lib/ai/tts";

/**
 * Read aloud: the speaker buttons on Flashcards, Quiz, Learn and Summary.
 * Reads with a Gemini voice through Firebase AI Logic (lib/ai/tts.ts) only. Speech output is cloud only,
 * so speakers are hidden when Firebase isn't set up, when offline, or with "On-device only" on.
 * speak(key, text) / toggle(key, text); `current` is the key being read (lights up the right button).
 */

interface VoiceValue {
  /** This browser can play Gemini speech (Firebase configured, Web Audio present) */
  supported: boolean;
  /** Speakers show: supported, online, Read aloud on and "On-device only" off */
  enabled: boolean;
  online: boolean;
  current: string | null;
  /** `pace` scales the reading rate from Settings. `language` is kept for callers; Gemini detects it. */
  speak: (key: string, text: string, language?: string, pace?: number) => boolean;
  toggle: (key: string, text: string, language?: string) => boolean;
  stop: () => void;
}

const VoiceContext = createContext<VoiceValue | null>(null);

export function VoiceProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const [supported, setSupported] = useState(false);
  const [online, setOnline] = useState(true);
  const [current, setCurrent] = useState<string | null>(null);
  const currentRef = useRef<string | null>(null);
  const speechRef = useRef<CloudSpeech | null>(null);
  const run = useRef(0); // bumps on every start/stop so an old reading's callbacks are ignored
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const announce = useCallback((key: string | null) => {
    currentRef.current = key;
    setCurrent(key);
  }, []);

  const stop = useCallback(() => {
    run.current++;
    speechRef.current?.stop();
    speechRef.current = null;
    if (currentRef.current !== null) announce(null);
  }, [announce]);

  useEffect(() => {
    // Web Audio, the Firebase config and the connection are only known in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(cloudTtsAvailable());
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => {
      setOnline(false);
      stop();
    };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener("pagehide", stop);
    };
  }, [stop]);

  const enabled = supported && online && settings.readAloud !== false && !settings.deviceOnly;
  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
    // Turned off (Settings): silence the audio now; `current` clears on the next speak or stop
    if (!enabled) {
      run.current++;
      speechRef.current?.stop();
      speechRef.current = null;
    }
  }, [enabled]);

  // Returns false when it can't speak (Gemini voice unavailable, or no text)
  const speak = useCallback(
    (key: string, raw: string, _language?: string, pace = 1) => {
      stop();
      const text = String(raw || "").replace(/\s+/g, " ").trim();
      if (!text || !enabledRef.current) return false;
      const rate = Math.min(2, Math.max(0.5, (Number(settingsRef.current.ttsRate) || 1) * pace));
      const chosen = settingsRef.current.ttsVoice;
      const id = ++run.current;
      const speech = speakCloud(text, { voice: isGeminiVoice(chosen) ? chosen : DEFAULT_GEMINI_VOICE, rate });
      speechRef.current = speech;
      announce(key);
      const done = () => {
        if (run.current !== id) return;
        speechRef.current = null;
        announce(null);
      };
      speech.done.then(done, (e) => {
        if (run.current === id) console.warn("[Scholia] Gemini voice failed", e);
        done();
      });
      return true;
    },
    [announce, stop],
  );

  // Same key again = stop (the speaker buttons work as play / stop)
  const toggle = useCallback(
    (key: string, text: string, language?: string) => {
      if (currentRef.current === key) {
        stop();
        return false;
      }
      return speak(key, text, language);
    },
    [speak, stop],
  );

  const value = useMemo<VoiceValue>(() => ({ supported, enabled, online, current, speak, toggle, stop }), [supported, enabled, online, current, speak, toggle, stop]);
  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoice(): VoiceValue {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error("useVoice must be used inside <VoiceProvider>");
  return ctx;
}

/** Stops reading aloud when the component (a page) unmounts, like a full page load did */
export function useStopVoiceOnLeave() {
  const { stop } = useVoice();
  useEffect(() => () => stop(), [stop]);
}

/**
 * For pages with speaker buttons: `show` is false when the Gemini voice can't be used
 * (read aloud off, offline, "On-device only", Firebase not set up); `on(key)` lights up the button that is reading.
 */
export function useSpeakers(language?: string) {
  const v = useVoice();
  return {
    show: v.enabled,
    on: (key: string) => v.current === key,
    toggle: (key: string, text: string) => {
      if (v.enabled) v.toggle(key, text, language);
    },
    stop: v.stop,
  };
}
