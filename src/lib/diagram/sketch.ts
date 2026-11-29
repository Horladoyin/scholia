/*
 * Sketch geometry: where every label in a model's sketch goes, so nothing is written on top of anything else.
 * Pure functions (no React, no DOM) so scripts/test-diagrams.ts can check them against real model output.
 */
import type { SketchShape } from "../../types";

/** A label's font size so it fits inside a shape this wide, or 0 when it would be too small to read there */
export function fitSize(text: string, width: number): number {
  const size = Math.min(15, (width - 4) / (text.length * 0.58));
  return size >= 8.5 ? size : 0;
}

/** A text shape's lines: wrapped near 34 characters, at most 3 lines */
function wrapText(text: string, max = 34): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if (cur && (cur + " " + w).length > max) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

export type Box = { x0: number; y0: number; x1: number; y1: number };
export const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
export const inside = (x: number, y: number, b: Box) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;

/** The outline of a rect, grid or circle (null for marks without an inside) */
export function shapeBox(s: SketchShape): Box | null {
  if (s.kind === "rect" || s.kind === "grid") return { x0: s.x, y0: s.y, x1: s.x + (s.w || 0), y1: s.y + (s.h || 0) };
  if (s.kind === "circle") return { x0: s.x - (s.r || 0), y0: s.y - (s.r || 0), x1: s.x + (s.r || 0), y1: s.y + (s.r || 0) };
  return null;
}

/**
 * How a text shape is drawn: wrapped lines running down from y, a centre kept inside the canvas,
 * and moved below any shape it would otherwise be written over (text meant to sit inside a shape stays).
 */
export function textLayout(s: SketchShape, shapes: SketchShape[]) {
  const lines = wrapText(s.text || "");
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const home = shapes
    .map(shapeBox)
    .filter((b): b is Box => !!b && inside(s.x, s.y, b))
    .sort((a, b) => a.x1 - a.x0 - (b.x1 - b.x0))[0];
  const room = home ? home.x1 - home.x0 - 6 : 300;
  const size = Math.max(home ? 8 : 10, Math.min(15, room / (longest * 0.56)));
  const half = (longest * size * 0.56) / 2;
  const x = Math.min(Math.max(s.x, half + 6), 320 - half - 6);
  const lh = size * 1.25;
  const boxes = shapes.map(shapeBox).filter((b): b is Box => !!b && !inside(s.x, s.y, b));
  let top = s.y;
  for (let k = 0; k < 4; k++) {
    const mine = { x0: x - half, y0: top - size, x1: x + half, y1: top + (lines.length - 1) * lh + 4 };
    const over = boxes.find((b) => hit(b, mine));
    if (!over) break;
    top = over.y1 + size + 4;
  }
  return { lines, size, x, lh, top, bottom: top + (lines.length - 1) * lh + 4 };
}

export type Label = { x: number; y: number; anchor: "start" | "middle" | "end"; size: number; box: Box; lines?: string[]; leader?: [number, number, number, number] };

/** A label split over two lines near its middle word break, or null for one word */
function twoLines(text: string): [string, string] | null {
  const words = text.split(/\s+/);
  if (words.length < 2) return null;
  let best: [string, string] | null = null;
  for (let i = 1; i < words.length; i++) {
    const pair: [string, string] = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    if (!best || Math.max(...pair.map((l) => l.length)) < Math.max(...best.map((l) => l.length))) best = pair;
  }
  return best;
}

/** Whether another shape is drawn inside this one (then its label goes along the top, not the middle): the top of the highest one */
function holdsOthers(s: SketchShape, shapes: SketchShape[]): number | null {
  const b = shapeBox(s);
  if (!b) return null;
  let top: number | null = null;
  for (const o of shapes) {
    if (o === s) continue;
    const ob = shapeBox(o);
    const y = ob ? (inside((ob.x0 + ob.x1) / 2, (ob.y0 + ob.y1) / 2, b) ? ob.y0 : null) : o.kind === "text" && inside(o.x, o.y, b) ? o.y - 14 : null;
    if (y !== null) top = top === null ? y : Math.min(top, y);
  }
  return top;
}

const labelBox = (x: number, y: number, w: number, size: number, anchor: Label["anchor"]): Box => {
  const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  return { x0, y0: y - size * 0.85, x1: x0 + w, y1: y + size * 0.25 };
};

/**
 * Where every label in a sketch goes, worked out together so none lands on another:
 * - a box or circle label sits inside when it fits (along the top when other shapes are drawn inside);
 *   otherwise just outside (above, below, right or left), on the first side that's free;
 * - an arrow's label sits beside the middle of the arrow, never on the line, on whichever side is free.
 * "Free" means clear of other labels, other shapes' outlines (not the ones it's drawn inside) and other lines.
 */
export function placeLabels(shapes: SketchShape[]): Map<number, Label> {
  const out = new Map<number, Label>();
  const used: Box[] = [];
  const outlines = shapes.map(shapeBox);
  for (const s of shapes) {
    if (s.kind !== "text") continue;
    const t = textLayout(s, shapes);
    const w = Math.max(...t.lines.map((l) => l.length)) * t.size * 0.56;
    used.push({ x0: t.x - w / 2, y0: t.top - t.size, x1: t.x + w / 2, y1: t.bottom });
  }
  // Points along every line and arrow, so a label isn't put on top of another stroke
  const strokes = shapes.map((s) => {
    if (s.kind !== "line" && s.kind !== "arrow") return [];
    const dx = (s.x2 ?? s.x) - s.x;
    const dy = (s.y2 ?? s.y) - s.y;
    const n = Math.max(2, Math.ceil(Math.hypot(dx, dy) / 4));
    return Array.from({ length: n + 1 }, (_, k) => [s.x + (dx * k) / n, s.y + (dy * k) / n] as const);
  });
  const crosses = (b: Box, own: number) => strokes.some((pts, j) => j !== own && pts.some(([px, py]) => px > b.x0 - 2 && px < b.x1 + 2 && py > b.y0 - 2 && py < b.y1 + 2));
  /** Clear of labels, lines, and the outlines of shapes other than `own` and the ones it sits inside */
  const free = (b: Box, own: number) => {
    const me = outlines[own];
    const blocked = outlines.some((o, j) => {
      if (!o || j === own) return false;
      if (me && inside((me.x0 + me.x1) / 2, (me.y0 + me.y1) / 2, o)) return false; // a shape it's drawn inside
      // A label may sit inside a container (a box with other shapes in it), just not across an edge
      if (inside(b.x0, b.y0, o) && inside(b.x1, b.y1, o) && holdsOthers(shapes[j], shapes) !== null) return false;
      return hit(o, b);
    });
    return !blocked && !used.some((u) => hit(u, b)) && !crosses(b, own) && b.x0 >= 2 && b.x1 <= 318 && b.y0 >= -30;
  };

  // 1. Labels that fit inside their own shape
  const outside: number[] = [];
  shapes.forEach((s, i) => {
    if (!s.text || (s.kind !== "rect" && s.kind !== "circle")) return;
    const width = s.kind === "rect" ? s.w || 0 : (s.r || 0) * 1.8;
    const fit = fitSize(s.text, width);
    const cx = s.kind === "rect" ? s.x + (s.w || 0) / 2 : s.x;
    if (!fit) {
      // Two lines inside a box tall enough, before giving up and writing it outside
      const pair = s.kind === "rect" && holdsOthers(s, shapes) === null ? twoLines(s.text) : null;
      const size = pair ? fitSize(pair[0].length > pair[1].length ? pair[0] : pair[1], width) : 0;
      if (pair && size && (s.h || 0) >= size * 2.6 + 6) {
        const lh = size * 1.2;
        const y = s.y + (s.h || 0) / 2 - lh / 2 + size * 0.34;
        const w = Math.max(...pair.map((l) => l.length)) * size * 0.56;
        const lab = { x: cx, y, anchor: "middle" as const, size, lines: pair, box: { x0: cx - w / 2, y0: y - size, x1: cx + w / 2, y1: y + lh + 3 } };
        used.push(lab.box);
        return void out.set(i, lab);
      }
      return void outside.push(i);
    }
    if (s.kind === "rect") {
      const inner = holdsOthers(s, shapes);
      if (inner !== null) {
        const size = Math.min(13, fit);
        if (inner - s.y < size + 8) return void outside.push(i);
        const y = s.y + size + 3;
        const lab = { x: cx, y, anchor: "middle" as const, size, box: labelBox(cx, y, s.text.length * size * 0.56, size, "middle") };
        used.push(lab.box);
        return void out.set(i, lab);
      }
    }
    const cy = s.kind === "rect" ? s.y + (s.h || 0) / 2 + fit * 0.34 : s.y + fit * 0.34;
    const lab = { x: cx, y: cy, anchor: "middle" as const, size: fit, box: labelBox(cx, cy, s.text.length * fit * 0.56, fit, "middle") };
    used.push(lab.box);
    out.set(i, lab);
  });

  // 2. Labels too long for their shape: just outside it, on a free side
  for (const i of outside) {
    const s = shapes[i];
    const size = 12;
    const w = (s.text || "").length * size * 0.56;
    const b = outlines[i] as Box;
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const tries: [number, number, Label["anchor"]][] = [
      [cx, b.y0 - 5, "middle"],
      [cx, b.y1 + size + 2, "middle"],
      [b.x1 + 5, cy + size * 0.34, "start"],
      [b.x0 - 5, cy + size * 0.34, "end"],
    ];
    const opts = tries.map(([x, y, anchor]) => ({ x, y, anchor, size, box: labelBox(x, y, w, size, anchor) }));
    const pick = opts.find((o) => free(o.box, i)) || opts[0];
    used.push(pick.box);
    out.set(i, pick);
  }

  // 3. Arrow labels: beside the middle of the arrow
  shapes.forEach((s, i) => {
    if (s.kind !== "arrow" || !s.text) return;
    const dx = (s.x2 ?? s.x) - s.x;
    const dy = (s.y2 ?? s.y) - s.y;
    const len = Math.hypot(dx, dy) || 1;
    const mx = s.x + dx / 2;
    const my = s.y + dy / 2;
    // The two normals; try the one pointing up (or right, for an upright arrow) first
    let nx = -dy / len;
    let ny = dx / len;
    if (ny > 0.01 || (Math.abs(ny) <= 0.01 && nx < 0)) {
      nx = -nx;
      ny = -ny;
    }
    const text = s.text;
    const place = (sx: number, sy: number, gap = 9, size = 13): Label => {
      const w = text.length * size * 0.56;
      const ax = mx + sx * gap;
      const ay = my + sy * gap;
      const anchor: Label["anchor"] = sx > 0.35 ? "start" : sx < -0.35 ? "end" : "middle";
      const y = sy > 0.35 ? ay + 11 : sy < -0.35 ? ay - 2 : ay + 4.5;
      const box = labelBox(ax, y, w, size, anchor);
      // Far from its arrow: a thin line from the label's near edge back to the arrow's middle
      const leader: [number, number, number, number] | undefined = gap > 20 ? [mx + sx * 3, my + sy * 3, mx + sx * (gap - 4), sy < 0 ? box.y1 + 1 : box.y0 - 1] : undefined;
      return { x: ax, y, anchor, size, box, leader };
    };
    // This side, the other side, a little further out, smaller (a short arrow between two boxes), then well clear
    const tries = [
      place(nx, ny),
      place(-nx, -ny),
      place(nx, ny, 16),
      place(-nx, -ny, 16),
      place(nx, ny, 7, 11),
      place(-nx, -ny, 7, 11),
      place(nx, ny, 7, 10),
      place(-nx, -ny, 7, 10),
      ...[28, 44, 60].flatMap((g) => [place(nx, ny, g), place(-nx, -ny, g)]),
    ];
    const pick = tries.find((t) => free(t.box, i)) || tries[0];
    used.push(pick.box);
    out.set(i, pick);
  });
  return out;
}

/** The height a sketch actually uses (labels outside shapes included), so a short drawing isn't padded to the full canvas */
export function sketchBox(shapes: SketchShape[]): [number, number] {
  let top = 180;
  let bottom = 0;
  for (const s of shapes) {
    const ys =
      s.kind === "text" ? [textLayout(s, shapes).top - 14, textLayout(s, shapes).bottom]
      : s.kind === "circle" ? [s.y - (s.r || 0), s.y + (s.r || 0)]
      : s.kind === "line" || s.kind === "arrow" ? [Math.min(s.y, s.y2 ?? s.y) - 2, Math.max(s.y, s.y2 ?? s.y) + 2]
      : [s.y, s.y + (s.h || 0)];
    top = Math.min(top, ys[0]);
    bottom = Math.max(bottom, ys[1]);
  }
  for (const l of placeLabels(shapes).values()) {
    top = Math.min(top, l.box.y0);
    bottom = Math.max(bottom, l.box.y1);
  }
  top = Math.max(-30, top - 8);
  bottom = Math.min(240, bottom + 8);
  return bottom - top < 40 ? [0, 180] : [top, bottom - top];
}
