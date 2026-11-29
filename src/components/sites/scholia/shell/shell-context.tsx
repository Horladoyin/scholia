"use client";

import { createContext, useContext, useEffect, useRef, type RefObject } from "react";
import type { ToolMode } from "@/types";

/** What pages can use from the app shell: the scroll container, the mobile drawer, and sidebar hooks. */

export interface ShellHandlers {
  /** What "New session" does on this page (default: go to the home page) */
  onNewSession?: () => void;
  /** Switch the tool in place (default: open /?mode=…) */
  onStudyMode?: (mode: ToolMode) => void;
}

export interface ShellValue {
  mainRef: RefObject<HTMLDivElement | null>;
  /** Where the study chat panel and rail are placed (next to the page, inside the flex row) */
  chatSlot: HTMLDivElement | null;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  handlers: RefObject<ShellHandlers>;
}

export const ShellContext = createContext<ShellValue | null>(null);

export function useShell(): ShellValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <AppShell>");
  return ctx;
}

/** Lets the current page take over "New session" and the sidebar's study tools while it is mounted */
export function useShellHandlers(next: ShellHandlers) {
  const { handlers } = useShell();
  const latest = useRef(next);
  useEffect(() => {
    latest.current = next;
  });
  useEffect(() => {
    const ref = handlers;
    ref.current = {
      onNewSession: latest.current.onNewSession && (() => latest.current.onNewSession?.()),
      onStudyMode: latest.current.onStudyMode && ((m) => latest.current.onStudyMode?.(m)),
    };
    return () => {
      ref.current = {};
    };
  }, [handlers]);
}
