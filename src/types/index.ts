export type ToolMode = "guide" | "quiz" | "flashcards";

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
  /** Speaker buttons on Study guide, Quiz and Flashcards */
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

/** A one-page study guide. Text fields may hold **bold**, `code` and $maths$; formulas and symbols are LaTeX. */
export interface GuideData {
  /** "<Subject> Study Guide: <topic>" */
  title: string;
  topic: string;
  /** The core concept: what it is and why it matters, 2–3 sentences */
  concept: string;
  /** The main types, stages or parts side by side (dropped when the model's table didn't hold together) */
  table: { title: string; head: string[]; rows: string[][] } | null;
  /** [name, LaTeX] */
  formulas: [string, string][];
  /** [symbol in LaTeX, what it stands for]: the "Where:" list under the formulas */
  variables: [string, string][];
  /** [label, one sentence] */
  takeaways: [string, string][];
}

export interface Deck {
  title: string;
  cards: [string, string][];
}

// ---------- Drawings and blocks inside rich text ----------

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

/** A block the rich-text checks turn a drawing or table into. `**word**` marks a key word. */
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
