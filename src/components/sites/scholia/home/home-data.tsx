import type { ReactNode } from "react";
import type { ToolMode } from "@/types";

/** Home page content: per-tool composer options, headlines and the "Try an example" cards. */

export interface ToolOption {
  key: string;
  label: string;
  values: string[];
  value: string;
}

// Gemini Nano (Chrome's built-in model) writes these languages; others go to the cloud
export const DEVICE_LANGS = ["Auto", "English", "Spanish", "Japanese"];
const LANGS = ["Auto", "English", "Spanish", "Japanese", "French", "German", "Portuguese", "Arabic", "Hindi", "Chinese", "Yoruba"];
const lang: ToolOption = { key: "language", label: "Language", values: LANGS, value: "Auto" };

export const TOOLS: Record<ToolMode, { options: ToolOption[] }> = {
  guide: {
    options: [{ key: "level", label: "Level", values: ["All Levels", "Beginner", "Intermediate", "Advanced"], value: "All Levels" }, lang],
  },
  quiz: {
    options: [{ key: "count", label: "Questions", values: ["5", "10", "15", "20"], value: "10" }, { key: "difficulty", label: "Difficulty", values: ["Easy", "Medium", "Hard"], value: "Medium" }, lang],
  },
  flashcards: {
    options: [{ key: "count", label: "Cards", values: ["10", "20", "30"], value: "10" }, { key: "difficulty", label: "Difficulty", values: ["Easy", "Medium", "Hard"], value: "Medium" }, lang],
  },
};

// Files every tool takes from the + button: documents (PDF, Word, TXT, Markdown) and images (PNG, JPG, WebP)
export const ACCEPT = ".pdf,.docx,.txt,.md,application/pdf,text/plain,text/markdown,image/png,image/jpeg,image/webp";

export const PLACEHOLDERS: Record<ToolMode, string> = {
  guide: "Type a topic, paste your notes or attach a file for a one-page study guide…",
  quiz: "Type a topic, paste your notes or attach a file to make a quiz…",
  flashcards: "Type a topic, paste your notes or attach a file to make flashcards…",
};

export const TITLES: Record<ToolMode, string> = {
  guide: "What are you studying today?",
  quiz: "What do you want to be quizzed on?",
  flashcards: "What do you want to memorize?",
};

export interface Example {
  icon: string;
  title: string;
  /** What kind of material it is, shown under the title */
  kind: string;
  text: string;
}

export const EXAMPLE_ICONS: Record<string, ReactNode> = {
  orbit: (
    <>
      <path d="M20.341 6.484A10 10 0 0 1 10.266 21.85" />
      <path d="M3.659 17.516A10 10 0 0 1 13.74 2.152" />
      <circle cx="12" cy="12" r="3" />
      <circle cx="19" cy="5" r="2" />
      <circle cx="5" cy="19" r="2" />
    </>
  ),
  leaf: (
    <>
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </>
  ),
  sigma: (
    <>
      <path d="M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </>
  ),
  scroll: (
    <>
      <path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4" />
      <path d="M19 17V5a2 2 0 0 0-2-2H4" />
    </>
  ),
  flask: (
    <>
      <path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2" />
      <path d="M8.5 2h7" />
      <path d="M7 16h10" />
    </>
  ),
  news: (
    <>
      <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
      <path d="M18 14h-8" />
      <path d="M15 18h-5" />
      <path d="M10 6h8v4h-8V6Z" />
    </>
  ),
  atom: (
    <>
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <ellipse cx="12" cy="12" rx="10" ry="4" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" />
    </>
  ),
  drop: (
    <>
      <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" />
    </>
  ),
  lang: (
    <>
      <path d="m5 8 6 6" />
      <path d="m4 14 6-6 2-3" />
      <path d="M2 5h12" />
      <path d="M7 2h1" />
      <path d="m22 22-5-10-5 10" />
      <path d="M14 18h6" />
    </>
  ),
  cell: (
    <>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="3" />
      <path d="M7 7h.01" />
      <path d="M17 8h.01" />
      <path d="M8 17h.01" />
    </>
  ),
  code: (
    <>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </>
  ),
};

export const EXAMPLES: Record<ToolMode, Example[]> = {
  guide: [
    { icon: "atom", title: "Newton's laws of motion", kind: "Physics", text: "Newton's three laws of motion and the formula F = ma" },
    { icon: "leaf", title: "Photosynthesis", kind: "Biology", text: "How photosynthesis works: the two stages and the equation" },
    { icon: "drop", title: "The water cycle", kind: "Geography", text: "The stages of the water cycle" },
  ],
  quiz: [
    { icon: "orbit", title: "The solar system", kind: "Astronomy", text: "The planets of the solar system and what makes each one different" },
    { icon: "cell", title: "Parts of a cell", kind: "Biology", text: "The parts of an animal cell and what each one does" },
    { icon: "scroll", title: "Ancient Egypt", kind: "History", text: "Ancient Egypt: pharaohs, pyramids and the Nile" },
  ],
  flashcards: [
    { icon: "lang", title: "Spanish greetings", kind: "Languages", text: "Common Spanish greetings and their meanings" },
    { icon: "flask", title: "Chemical symbols", kind: "Chemistry", text: "Common chemical elements and their symbols" },
    { icon: "code", title: "Python basics", kind: "Computing", text: "Key Python terms for beginners and what they mean" },
  ],
};
