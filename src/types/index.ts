export type ToolMode = "learn" | "summary" | "quiz" | "flashcards";

export type PageKey = "home" | "library" | ToolMode | "settings" | "help";

export type Theme = "light" | "dark" | "system";

export interface Settings {
  language: string;
  reduceMotion: boolean;
  defaultTool: ToolMode;
  showExamples: boolean;
  /** Show "On-device / Cloud" on each answer */
  showRunBadge: boolean;
  keepOffline: boolean;
  /** true = never use the cloud */
  deviceOnly: boolean;
  /** Speaker buttons on Flashcards, Quiz, Learn and Summary */
  readAloud: boolean;
  /** A Gemini voice name for read aloud; "" = the default (Kore) */
  ttsVoice: string;
  ttsRate: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
}

export interface AuthSession {
  token: string;
  user: User;
}

export type Where = "device" | "cloud";

export interface LibraryItem {
  id: string;
  type: ToolMode;
  title: string;
  meta: string;
  progress: number | null;
  savedAt: string;
  where: Where;
}

/**
 * Gemini Nano on this device:
 * "unsupported" = the browser has no built-in AI; "unavailable" = it does, but this device can't run the model.
 */
export type DeviceModelState = "available" | "downloading" | "downloadable" | "unavailable" | "unsupported" | "checking";

export type StatusTone = "st-ok" | "st-busy" | "st-info" | "st-off" | "st-bad";

export interface AiStatus {
  device: DeviceModelState;
  online: boolean;
  deviceOnly: boolean;
  cloud: [label: string, tone: StatusTone];
  using: "device" | "cloud" | "none";
  /** 0–1 while a download started here is running, else null */
  progress: number | null;
  /** Why the last download failed, or "" */
  downloadError: string;
  /** Start downloading the on-device model. Call from a click. */
  download: () => void;
  /** Ask Chrome again (e.g. after the learner changed something in Chrome and came back) */
  recheck: () => void;
}

/** What the study chat knows about the page it is on */
export interface ChatContext {
  title: string;
  intro: string;
  simple?: string;
  realLife?: string;
  chunks: { h?: string; text: string }[];
  examples?: string[];
}

// ---------- Study content (written by the AI through Firebase AI Logic) ----------

/** [question, options, answer index, why] */
export type QuizQuestion = [string, string[], number, string];

/** points: [level, text]. Short shows level 1, Medium levels 1–2, Detailed all. **bold** marks key words. */
export interface SummaryData {
  title: string;
  topic: string;
  tldr: string;
  points: [number, string][];
  terms: [string, string][];
  quiz: QuizQuestion[];
}

export interface Deck {
  title: string;
  cards: [string, string][];
}

// ---------- Learn: a lesson written part by part ----------

/** A diagram the AI describes and the app draws (components/sites/scholia/learn/diagram.tsx) */
export type DiagramType = "mermaid" | "jsxgraph" | "molecule" | "boxes" | "sketch" | "graph" | "flow" | "cycle" | "tree" | "parts" | "compare" | "timeline" | "bars" | "line";

export interface DiagramItem {
  label: string;
  detail?: string;
  /** bars / line: the number (already worked out) */
  value?: number;
  /** compare: which column, "a" or "b" */
  side?: "a" | "b";
}

/**
 * One mark of a sketch, on a 320 × 180 canvas (x right, y down). The app draws it in ink;
 * the model never writes SVG. grid: `cells` row by row.
 */
export interface SketchShape {
  kind: "rect" | "circle" | "line" | "arrow" | "text" | "grid";
  x: number;
  y: number;
  w?: number;
  h?: number;
  r?: number;
  x2?: number;
  y2?: number;
  text?: string;
  cols?: number;
  rows?: number;
  cells?: string[];
  dashed?: boolean;
}

/** A function graph: the app reads the expressions itself (lib/math-expr.ts) and plots them */
export interface GraphSpec {
  /** "y = x^2 - 4", up to 3 */
  fns: string[];
  x: [number, number];
  y?: [number, number];
  points: { x: number; y: number; label?: string }[];
}

/**
 * Things and how they connect, with no positions: the app lays it out (lib/diagram/boxes.ts).
 * Written by the model as lines: "Chip { Transistor, Resistor }", "Server -> Router: packet A".
 */
export interface BoxesSpec {
  /** Which way the main flow runs, if the model said */
  dir?: "right" | "down";
  /** Every box. `parent` is the index of the box it's drawn inside. */
  nodes: { label: string; note?: string; parent?: number }[];
  /** Connections between boxes by index: an arrow (one way or both) or a plain line */
  edges: { from: number; to: number; label?: string; kind: "arrow" | "both" | "line" }[];
}

export interface Diagram {
  type: DiagramType;
  /** mermaid / jsxgraph: the code, drawn by that library */
  code?: string;
  /** graph: what to plot */
  graph?: GraphSpec;
  boxes?: BoxesSpec;
  /** sketch: what to draw */
  shapes?: SketchShape[];
  title: string;
  /** tree: the root; parts: the hub; compare: "A|B" column names */
  center?: string;
  items: DiagramItem[];
  caption?: string;
}

/** One block of a lesson part. `**word**` marks a key word. */
export type LessonBlock =
  | { kind: "text"; text: string }
  | { kind: "callout"; tone: "example" | "tip" | "mistake" | "remember"; text: string }
  | { kind: "define"; term: string; meaning: string }
  | { kind: "formula"; text: string; note?: string }
  | { kind: "steps"; title: string; steps: string[] }
  /** A short list: a lead-in sentence, then 2–7 items ("**Name**: a few words") */
  | { kind: "list"; text: string; items: string[] }
  | { kind: "code"; code: string; language?: string }
  | { kind: "table"; title: string; head: string[]; rows: string[][] }
  | { kind: "diagram"; diagram: Diagram };

/** A quick check at the end of a part */
export interface LessonCheck {
  question: string;
  options: string[];
  answer: number;
  why: string;
}

export interface LessonPart {
  heading: string;
  blocks: LessonBlock[];
  check?: LessonCheck;
  /** Where the AI wrote this part */
  where: Where;
  /** Rewritten with "Explain it another way" */
  simpler?: boolean;
  /** Why Gemini Nano was stopped before the cloud wrote it, when it was */
  stalled?: string;
}

/** The plan: written first, then each part */
export interface LessonOutline {
  title: string;
  topic: string;
  /** One line: why this matters */
  hook: string;
  parts: { heading: string; goal: string }[];
  terms: [string, string][];
  /** When this lesson is one topic of a course: where it sits, so its parts build on the topics before it */
  course?: { title: string; index: number; topics: string[] };
}

/** A lesson as written so far (parts are null until written); kept on the Learn request and in the library */
export interface SavedLesson {
  outline: LessonOutline;
  outlineWhere: Where;
  parts: (LessonPart | null)[];
  /** Answers to each part's check (the option picked), for the score */
  answers?: (number | null)[];
}

/** One stop on a course roadmap; its lesson is planned and written when the learner gets to it */
interface CourseTopic {
  heading: string;
  goal: string;
}

/** The roadmap: written first, as many topics as the subject needs */
export interface CourseRoadmap {
  title: string;
  topic: string;
  /** One line: why this matters */
  hook: string;
  topics: CourseTopic[];
}

/** A course as written so far: each topic's lesson is null until its turn */
export interface SavedCourse {
  roadmap: CourseRoadmap;
  roadmapWhere: Where;
  lessons: (SavedLesson | null)[];
  /** The topic being studied */
  current: number;
}
