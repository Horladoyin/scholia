"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Settings } from "@/types";
import { readJson, writeJson } from "@/lib/storage";

/** User preferences, saved in this browser. Edited on /settings, read across the app. */

const SETTINGS_KEY = "scholia.settings";

const DEFAULT_SETTINGS: Settings = {
  language: "en",
  reduceMotion: false,
  defaultTool: "guide",
  showExamples: true,
  showRunBadge: true,
  keepOffline: true,
  deviceOnly: false,
  readAloud: true,
  ttsVoice: "",
  ttsRate: 1,
};

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>(SETTINGS_KEY, {}) };
}

interface SettingsValue {
  settings: Settings;
  /** false until the saved settings have been read (the first render uses the defaults) */
  loaded: boolean;
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  reset: () => void;
}

const SettingsContext = createContext<SettingsValue | null>(null);

const applyMotion = (on: boolean) => document.documentElement.classList.toggle("reduce-motion", on);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const s = loadSettings();
    // Saved settings are only readable in the browser, so they arrive after the first render
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(s);
    setLoaded(true);
    applyMotion(s.reduceMotion);
    // Another tab changed a setting
    const onStorage = (e: StorageEvent) => {
      if (e.key !== SETTINGS_KEY) return;
      const next = loadSettings();
      setSettings(next);
      applyMotion(next.reduceMotion);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const set = useCallback<SettingsValue["set"]>((key, value) => {
    const next = { ...loadSettings(), [key]: value };
    writeJson(SETTINGS_KEY, next);
    setSettings(next);
    if (key === "reduceMotion") applyMotion(!!value);
  }, []);

  const reset = useCallback(() => {
    writeJson(SETTINGS_KEY, DEFAULT_SETTINGS);
    setSettings(DEFAULT_SETTINGS);
    applyMotion(false);
  }, []);

  const value = useMemo(() => ({ settings, loaded, set, reset }), [settings, loaded, set, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside <SettingsProvider>");
  return ctx;
}
