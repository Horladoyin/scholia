import type { Diagram, DiagramItem, DiagramType, GraphSpec, LessonBlock } from "@/types";
import { arr, clean, isObj } from "@/lib/ai/study";
import { compileExpression } from "@/lib/math-expr";
import { parseBoxes } from "@/lib/diagram/boxes";
import { toShapes } from "@/lib/diagram/shapes";
import { fixCompare } from "@/lib/diagram/compare";
import { isLibType } from "@/lib/diagram/libs";

/**
 * Checks for the drawings and tables the AI writes inside rich text (rich/rich-text.tsx): a diagram in a format a
 * real library draws (Mermaid, JSXGraph, a SMILES molecule) or one of the app's own shapes, and a table written as
 * "a | b | c" rows. Anything malformed is dropped, never drawn.
 */

const DIAGRAM_TYPES: DiagramType[] = ["mermaid", "jsxgraph", "molecule", "boxes", "sketch", "graph", "flow", "cycle", "tree", "parts", "compare", "timeline", "bars", "line"];

// ---------- checks (exported for tests) ----------

const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

const MIN_ITEMS: Record<DiagramType, number> = { boxes: 0, mermaid: 0, jsxgraph: 0, molecule: 0, sketch: 0, graph: 0, flow: 2, cycle: 3, tree: 2, parts: 2, compare: 2, timeline: 2, bars: 2, line: 3 };
const MAX_ITEMS: Record<DiagramType, number> = { boxes: 0, mermaid: 0, jsxgraph: 0, molecule: 0, sketch: 0, graph: 0, flow: 6, cycle: 6, tree: 6, parts: 6, compare: 8, timeline: 7, bars: 8, line: 12 };

/** Graph lines ("y = x^2 - 4", "x -3 3", "point 2 0 root") → a graph the app can plot, or null */
function toGraph(lines: string[]): GraphSpec | null {
  const fns: string[] = [];
  const points: GraphSpec["points"] = [];
  let x: [number, number] | null = null;
  let y: [number, number] | undefined;
  const range = (a: string, b: string): [number, number] | null => {
    const lo = Number(a);
    const hi = Number(b);
    return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && hi - lo <= 1e6 ? [lo, hi] : null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    const words = line.split(/\s+/);
    const head = words[0]?.toLowerCase();
    if (head === "point" && words.length >= 3) {
      const px = Number(words[1]);
      const py = Number(words[2]);
      if (Number.isFinite(px) && Number.isFinite(py) && points.length < 6) points.push({ x: px, y: py, label: cap(words.slice(3).join(" "), 20) || undefined });
    } else if ((head === "x" || head === "y") && words.length === 3 && !line.includes("=")) {
      const r = range(words[1], words[2]);
      if (r && head === "x") x = r;
      if (r && head === "y") y = r;
    } else if (/=/.test(line) && fns.length < 3 && compileExpression(line)) {
      fns.push(cap(line, 60));
    }
  }
  if (!fns.length) return null;
  const g: GraphSpec = { fns, x: x || [-5, 5], points };
  if (y) g.y = y;
  return g;
}

const MERMAID_KINDS = /^(flowchart|graph|sequenceDiagram|stateDiagram(-v2)?|timeline|mindmap|pie|xychart(-beta)?|classDiagram|erDiagram|journey|quadrantChart|block(-beta)?|sankey(-beta)?)\b/;

/**
 * A library diagram's lines → the code that's drawn, or null. Light tidying only (the library's own parser
 * is the real check, in lib/diagram/libs.ts): Mermaid loses styling and directives, JessieCode gets its
 * missing semicolons, a SMILES string loses spaces.
 */
function libCode(type: string, lines: string[]): string | null {
  const ls = lines.flatMap((l) => l.split("\n")).map((l) => l.trimEnd()).filter((l) => l.trim());
  if (!ls.length || ls.length > 40) return null;
  if (type === "mermaid") {
    const kept = ls.filter((l) => !/^\s*(%%|style\b|classDef\b|class\b|linkStyle\b|click\b)/.test(l));
    // A small model often runs the first node onto the header line ("flowchart LRS[…", "flowchart TD A --> B"): split it off
    const head = /^\s*((?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT))(?:\s+|(?=[A-Za-z0-9_]+\s*[[({>-]))(\S.*)$/.exec(kept[0] || "");
    if (head) kept.splice(0, 1, head[1], `  ${head[2]}`);
    if (!MERMAID_KINDS.test(kept[0]?.trim() || "")) return null;
    // A header alone ("flowchart LR") draws an empty box
    if (kept.length < 2) return null;
    const code = kept.join("\n");
    return code.length <= 2500 ? code : null;
  }
  if (type === "jsxgraph") {
    const code = ls.map((l) => (/[;{}]\s*$/.test(l) ? l : `${l};`)).join("\n");
    return code.length <= 2500 && !/\b(window|document|eval|import|fetch|XMLHttpRequest)\b/.test(code) ? code : null;
  }
  if (type === "molecule") {
    const smiles = ls[0].replace(/\s+/g, "");
    return /^[A-Za-z0-9@+\-\[\]()=#$:/\\%.*]{1,200}$/.test(smiles) ? smiles : null;
  }
  return null;
}

/** A diagram the app can draw, or null */
export function toDiagram(v: unknown): Diagram | null {
  if (!isObj(v)) return null;
  const type = clean(v.type) as DiagramType;
  if (!DIAGRAM_TYPES.includes(type)) return null;
  if (isLibType(type)) {
    const code = libCode(type, arr(v.shapes).map(clean));
    if (!code) return null;
    const d: Diagram = { type, title: cap(clean(v.title), 80) || "Diagram", items: [], code };
    const caption = cap(clean(v.caption), 160);
    if (caption) d.caption = caption;
    return d;
  }
  if (type === "graph") {
    const graph = toGraph(arr(v.shapes).map(clean));
    if (!graph) return null;
    const d: Diagram = { type, title: cap(clean(v.title), 80) || graph.fns.join(", "), items: [], graph };
    const caption = cap(clean(v.caption), 140);
    if (caption) d.caption = caption;
    return d;
  }
  if (type === "boxes") {
    const boxes = parseBoxes(arr(v.shapes).map(clean));
    if (!boxes) return null;
    const d: Diagram = { type, title: cap(clean(v.title), 80) || "Diagram", items: [], boxes };
    const caption = cap(clean(v.caption), 140);
    if (caption) d.caption = caption;
    return d;
  }
  if (type === "sketch") {
    const shapes = toShapes(arr(v.shapes));
    // A drawing needs a few marks, and at least one of them has to say something
    if (shapes.length < 2 || !shapes.some((x) => x.text || x.cells?.some(Boolean))) return null;
    const d: Diagram = { type, title: cap(clean(v.title), 80) || "Sketch", items: [], shapes };
    const caption = cap(clean(v.caption), 140);
    if (caption) d.caption = caption;
    return d;
  }
  const numeric = type === "bars" || type === "line";
  const items = arr(v.items)
    .map((x): DiagramItem | null => {
      if (!isObj(x)) return null;
      const label = cap(clean(x.label), 40);
      if (!label) return null;
      const it: DiagramItem = { label };
      const detail = cap(clean(x.detail), 90);
      if (detail) it.detail = detail;
      if (numeric) {
        const n = typeof x.value === "number" ? x.value : Number(clean(x.value));
        if (!Number.isFinite(n)) return null;
        it.value = n;
      }
      if (type === "compare") {
        const side = clean(x.side).toLowerCase();
        if (side !== "a" && side !== "b") return null;
        it.side = side;
      }
      return it;
    })
    .filter((x): x is DiagramItem => !!x)
    .slice(0, MAX_ITEMS[type]);
  if (items.length < MIN_ITEMS[type]) return null;
  const center = cap(clean(v.center), 60);
  if ((type === "tree" || type === "parts") && !center) return null;
  if (type === "compare" && !(items.some((i) => i.side === "a") && items.some((i) => i.side === "b"))) return null;
  if (type === "bars" && items.some((i) => (i.value as number) < 0)) return null;
  const d: Diagram = { type, title: cap(clean(v.title), 80) || "Diagram", items };
  if (center) d.center = center;
  const caption = cap(clean(v.caption), 140);
  if (caption) d.caption = caption;
  // A comparison has to know the two things it compares, and say at least two things about each
  if (type === "compare") {
    const f = fixCompare(d);
    if (!f || ["a", "b"].some((k) => f.items.filter((i) => i.side === k).length < 2)) return null;
    return f;
  }
  return d;
}

/** A lesson block, or null */
/** "| a | b |" rows (first row the column names) → a table, or null */
export function toTable(title: string, lines: string[]): Extract<LessonBlock, { kind: "table" }> | null {
  const cells = (row: string) => row.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => cap(c.trim(), 60));
  const rows = lines
    .filter((r) => r.includes("|") && !/^[\s|:-]+$/.test(r))
    .map(cells);
  const head = rows.shift() || [];
  const n = head.length;
  if (n < 2 || n > 6 || rows.length < 1) return null;
  const body = rows.slice(0, 10).map((r) => Array.from({ length: n }, (_, i) => r[i] || ""));
  return { kind: "table", title, head, rows: body };
}

/**
 * A define block that isn't a standard definition: a multi-word topic or field defined as "the study of …",
 * or a meaning that just repeats the term. Single-word fields (Ecology: the study of …) are real definitions.
 */
