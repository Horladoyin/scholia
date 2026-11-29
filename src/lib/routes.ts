import type { PageKey, ToolMode } from "@/types";

/** Route paths (trailing slash, matching next.config.ts) and the page key used to scope page styles. */

export const PATHS: Record<PageKey, string> = {
  home: "/",
  library: "/library/",
  learn: "/learn/",
  summary: "/summary/",
  quiz: "/quiz/",
  flashcards: "/flashcards/",
  settings: "/settings/",
  help: "/help/",
};

const KEYS = Object.keys(PATHS) as PageKey[];

/** "/quiz/" -> "quiz", "/" or anything unknown -> "home". The privacy page uses Help's page styles. */
export function pageFromPath(pathname: string | null): PageKey {
  const seg = (pathname || "/").split("/").filter(Boolean).pop() || "home";
  if (seg === "privacy") return "help";
  return (KEYS as string[]).includes(seg) ? (seg as PageKey) : "home";
}

/** A saved lesson, summary, quiz or deck has its own link: /quiz/?id=… (reload, back and bookmarks open the same one) */
export const itemPath = (tool: ToolMode, id: string) => `${PATHS[tool]}?id=${encodeURIComponent(id)}`;

export const homeWithMode = (mode: ToolMode) => `/?mode=${encodeURIComponent(mode)}`;

export const TOOL_PAGES: ToolMode[] = ["learn", "summary", "quiz", "flashcards"];

/** Hands a request from one page to the next (e.g. home -> /quiz) through sessionStorage */
export const requestKey = (tool: ToolMode) => `scholia.${tool}.request`;
export const LEARN_PREFILL_KEY = "scholia.learn.prefill";
