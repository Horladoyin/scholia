"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Theme } from "@/types";
import { readString, writeString } from "@/lib/storage";

/** Light / dark / auto. The saved theme is applied before the first paint by the script in app/layout.tsx. */

const THEME_KEY = "theme";

const getSavedTheme = (): Theme => {
  const t = readString(THEME_KEY);
  return t === "dark" || t === "system" ? t : "light";
};

function applyTheme(t: Theme) {
  const html = document.documentElement;
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (html.classList.contains("dark") === dark) return;
  // Switch every colour in the same frame (transitions off, see styles/shell.css)
  html.classList.add("theme-switching");
  html.classList.toggle("dark", dark);
  void getComputedStyle(document.body).backgroundColor;
  requestAnimationFrame(() => requestAnimationFrame(() => html.classList.remove("theme-switching")));
}

interface ThemeValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");

  useEffect(() => {
    const saved = getSavedTheme();
    // The saved theme can only be read in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setThemeState(saved);
    applyTheme(saved);
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => {
      if (getSavedTheme() === "system") applyTheme("system");
    };
    query.addEventListener("change", onSystem);
    return () => query.removeEventListener("change", onSystem);
  }, []);

  const setTheme = useCallback((t: Theme) => {
    writeString(THEME_KEY, t);
    setThemeState(t);
    applyTheme(t);
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
