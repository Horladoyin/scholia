/*
 * Reading a sketch: the model's shape lines ("rect 40 60 80 50 2 kg") checked and kept on the canvas.
 * No AI or Firebase imports, so scripts/test-diagrams.ts can run it in plain Node.
 */
import type { SketchShape } from "../../types";

const SHAPE_KINDS = ["rect", "circle", "line", "arrow", "text", "grid"] as const;
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

const W = 320;
const H = 180;
const clampX = (n: number) => Math.min(W - 4, Math.max(4, n));
const clampY = (n: number) => Math.min(H - 4, Math.max(4, n));
const n = (v: unknown): number | null => {
  const x = typeof v === "number" ? v : Number(clean(v));
  return Number.isFinite(x) ? x : null;
};

/** One sketch mark the app can draw, or null (kept inside the canvas, text kept short) */
/** "rect 40 60 80 50 2 kg" → a shape object (the model writes one short line per shape) */
function parseShape(line: string): Record<string, unknown> | null {
  const t = line.trim().split(/\s+/);
  const kind = (t.shift() || "").toLowerCase();
  const nums = (k: number) => t.slice(0, k).map(Number);
  const rest = (k: number) => t.slice(k).join(" ");
  if (kind === "rect" || kind === "grid") {
    const [x, y, w, h] = nums(4);
    if (kind === "rect") return { kind, x, y, w, h, text: rest(4) };
    const [cols, rows] = t.slice(4, 6).map(Number);
    return { kind, x, y, w, h, cols, rows, cells: rest(6).split(",").map((c) => c.trim()) };
  }
  if (kind === "circle") {
    const [x, y, r] = nums(3);
    return { kind, x, y, r, text: rest(3) };
  }
  if (kind === "line" || kind === "dashed" || kind === "arrow") {
    const [x, y, x2, y2] = nums(4);
    return { kind: kind === "dashed" ? "line" : kind, x, y, x2, y2, dashed: kind === "dashed", text: kind === "arrow" ? rest(4) : "" };
  }
  if (kind === "text") {
    const [x, y] = nums(2);
    return { kind, x, y, text: rest(2) };
  }
  return null;
}

/**
 * A drawing that runs off the canvas is scaled down (and moved) as a whole to fit inside it with a margin,
 * so a box drawn past the edge keeps its shape instead of being squashed against the edge.
 */
function fitCanvas(raw: unknown[]): unknown[] {
  const num = (x: unknown) => (typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const o of raw) {
    if (!isObj(o)) continue;
    const [x, y, w, h, r, x2, y2] = ["x", "y", "w", "h", "r", "x2", "y2"].map((k) => num(o[k]));
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const rr = Number.isFinite(r) ? r : 0;
    xs.push(x - rr, x + rr + (Number.isFinite(w) ? w : 0));
    ys.push(y - rr, y + rr + (Number.isFinite(h) ? h : 0));
    if (Number.isFinite(x2) && Number.isFinite(y2)) {
      xs.push(x2);
      ys.push(y2);
    }
  }
  if (!xs.length) return raw;
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (x0 >= 4 && x1 <= W - 4 && y0 >= 4 && y1 <= H - 4) return raw;
  const k = Math.min(1, (W - 20) / Math.max(1, x1 - x0), (H - 20) / Math.max(1, y1 - y0));
  // Centre what overflows; leave an axis alone when it already fits
  const dx = x0 < 4 || x1 > W - 4 ? (W - (x1 - x0) * k) / 2 - x0 * k : 0;
  const dy = y0 < 4 || y1 > H - 4 ? (H - (y1 - y0) * k) / 2 - y0 * k : 0;
  return raw.map((o) => {
    if (!isObj(o)) return o;
    const t: Record<string, unknown> = { ...o };
    for (const key of ["x", "x2"]) if (Number.isFinite(num(o[key]))) t[key] = Math.round((num(o[key]) * k + dx) * 10) / 10;
    for (const key of ["y", "y2"]) if (Number.isFinite(num(o[key]))) t[key] = Math.round((num(o[key]) * k + dy) * 10) / 10;
    for (const key of ["w", "h", "r"]) if (Number.isFinite(num(o[key]))) t[key] = Math.round(num(o[key]) * k * 10) / 10;
    return t;
  });
}

function toShape(v: unknown): SketchShape | null {
  if (typeof v === "string") v = parseShape(v);
  if (!isObj(v)) return null;
  const kind = clean(v.kind) as SketchShape["kind"];
  if (!(SHAPE_KINDS as readonly string[]).includes(kind)) return null;
  const x = n(v.x);
  const y = n(v.y);
  if (x === null || y === null) return null;
  const s: SketchShape = { kind, x: clampX(x), y: clampY(y) };
  // A text shape can be a short sentence (wrapped when drawn); labels on shapes stay short
  const text = cap(clean(v.text), kind === "text" ? 72 : 28);
  if (text) s.text = text;
  if (kind === "rect" || kind === "grid") {
    const w = n(v.w);
    const h = n(v.h);
    if (!w || !h || w < 6 || h < 6) return null;
    s.w = Math.min(w, W - s.x - 2);
    s.h = Math.min(h, H - s.y - 2);
    if (s.w < 6 || s.h < 6) return null;
  }
  if (kind === "circle") {
    const r = n(v.r);
    if (!r || r < 2) return null;
    s.r = Math.min(r, 80);
  }
  if (kind === "line" || kind === "arrow") {
    const x2 = n(v.x2);
    const y2 = n(v.y2);
    if (x2 === null || y2 === null) return null;
    s.x2 = clampX(x2);
    s.y2 = clampY(y2);
    if (Math.hypot(s.x2 - s.x, s.y2 - s.y) < 6) return null;
    if (v.dashed === true) s.dashed = true;
  }
  if (kind === "text" && !s.text) return null;
  if (kind === "grid") {
    const cols = Math.round(n(v.cols) || 0);
    const rows = Math.round(n(v.rows) || 0);
    if (cols < 1 || rows < 1 || cols > 6 || rows > 6) return null;
    s.cols = cols;
    s.rows = rows;
    s.cells = arr(v.cells).slice(0, cols * rows).map((c) => cap(clean(c), 10));
  }
  return s;
}

/** A sketch's shape lines → the shapes the app draws (scaled onto the canvas when they run off it) */
export function toShapes(lines: unknown[]): SketchShape[] {
  return fitCanvas(arr(lines).map((x) => (typeof x === "string" ? parseShape(x) : x)))
    .map(toShape)
    .filter((x): x is SketchShape => !!x)
    .slice(0, 24);
}
