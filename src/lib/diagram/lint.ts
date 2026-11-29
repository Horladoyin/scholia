/*
 * The drawing check: measures a finished diagram for the faults people notice (words on top of words,
 * words across a line or a box edge, arrows that stop in mid-air, things off the canvas) before anyone
 * sees it. Lesson diagrams that fail are redrawn once by the model, then dropped; sketches elsewhere
 * open as text. scripts/test-diagrams.ts runs it over every diagram that has gone wrong before.
 */
import type { SketchShape } from "../../types";
import { hit, inside, placeLabels, shapeBox, textLayout, type Box } from "./sketch";
import type { BoxesLayout } from "./boxes";

export type Problem = { code: "overlap" | "label-on-edge" | "broken-path" | "off-canvas" | "tiny" | "repeated-label" | "through-box" | "box-overlap" | "line-over-words"; serious: boolean; say: string };

const area = (b: Box) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const shared = (a: Box, b: Box): Box => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
/** More than a sliver in common (a pixel or two of touching isn't a fault anyone sees) */
const clash = (a: Box, b: Box) => hit(a, b) && area(shared(a, b)) > 6;
const within = (a: Box, b: Box) => a.x0 >= b.x0 - 1 && a.x1 <= b.x1 + 1 && a.y0 >= b.y0 - 1 && a.y1 <= b.y1 + 1;
/** Does box `l` cross the outline of `b` (partly in, partly out)? */
const straddles = (l: Box, b: Box) => clash(l, b) && !within(l, b);

/** Faults in a model's sketch, as it will be drawn */
export function lintSketch(shapes: SketchShape[]): Problem[] {
  const out: Problem[] = [];
  const labels = placeLabels(shapes);
  const named: { box: Box; text: string; own: number }[] = [];
  labels.forEach((l, i) => named.push({ box: l.box, text: shapes[i].text || "", own: i }));
  shapes.forEach((s, i) => {
    if (s.kind !== "text") return;
    const t = textLayout(s, shapes);
    const w = Math.max(...t.lines.map((x) => x.length)) * t.size * 0.56;
    named.push({ box: { x0: t.x - w / 2, y0: t.top - t.size, x1: t.x + w / 2, y1: t.bottom }, text: s.text || "", own: i });
  });

  // Words on words
  for (let a = 0; a < named.length; a++)
    for (let b = a + 1; b < named.length; b++)
      if (clash(named[a].box, named[b].box)) out.push({ code: "overlap", serious: true, say: `"${named[a].text}" and "${named[b].text}" are written on top of each other` });

  // Words across a shape's edge (its own included: a label half in, half out of its box)
  const outlines = shapes.map(shapeBox);
  for (const l of named)
    outlines.forEach((o, j) => {
      if (!o) return;
      if (straddles(l.box, o)) out.push({ code: "label-on-edge", serious: true, say: `"${l.text}" crosses the edge of ${shapes[j].text ? `"${shapes[j].text}"` : "a shape"}` });
    });

  // A line or arrow drawn across words (its own label aside): "support" running over "ground" and "ball"
  shapes.forEach((s, i) => {
    if (s.kind !== "arrow" && s.kind !== "line") return;
    const [x1, y1, x2, y2] = [s.x, s.y, s.x2 ?? s.x, s.y2 ?? s.y];
    for (const l of named) {
      if (l.own === i) continue;
      const b = { x0: l.box.x0 + 2, y0: l.box.y0 + 2, x1: l.box.x1 - 2, y1: l.box.y1 - 2 };
      let over = false;
      for (let t = 0; t <= 1; t += 0.03) if (inside(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, b)) over = true;
      if (over) out.push({ code: "line-over-words", serious: true, say: `${s.kind === "arrow" ? `the arrow${s.text ? ` "${s.text}"` : ""}` : "a line"} is drawn over the words "${l.text}"` });
    }
  });

  // Off the canvas
  for (const l of named) if (l.box.x0 < -1 || l.box.x1 > 321) out.push({ code: "off-canvas", serious: true, say: `"${l.text}" runs off the side of the drawing` });

  // Shapes too small to see
  shapes.forEach((s) => {
    if ((s.kind === "rect" || s.kind === "grid") && ((s.w || 0) < 12 || (s.h || 0) < 12)) out.push({ code: "tiny", serious: true, say: `the box "${s.text || ""}" is too thin to see` });
  });

  // A path with a gap: an arrow that ends in empty space near where another starts in empty space
  const near = (x: number, y: number) =>
    outlines.some((o) => o && inside(x, y, { x0: o.x0 - 10, y0: o.y0 - 10, x1: o.x1 + 10, y1: o.y1 + 10 })) ||
    shapes.some((s) => s.kind === "text" && Math.abs(s.x - x) < 40 && Math.abs(s.y - y) < 14);
  const loose = shapes
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.kind === "arrow" || s.kind === "line");
  for (const a of loose) {
    const ex = a.s.x2 ?? a.s.x;
    const ey = a.s.y2 ?? a.s.y;
    if (near(ex, ey)) continue;
    const gap = loose.find((b) => b.i !== a.i && !near(b.s.x, b.s.y) && Math.hypot(b.s.x - ex, b.s.y - ey) < 90 && Math.hypot(b.s.x - ex, b.s.y - ey) > 6);
    if (gap) out.push({ code: "broken-path", serious: true, say: `an arrow stops in empty space and another starts nearby, so the path has a gap (draw what's between them as a box)` });
  }

  // The same label on several arrows
  const arrowText = shapes.filter((s) => s.kind === "arrow" && s.text).map((s) => (s.text || "").toLowerCase());
  for (const t of new Set(arrowText)) if (arrowText.filter((x) => x === t).length > 1) out.push({ code: "repeated-label", serious: false, say: `"${t}" is written on more than one arrow` });

  return dedupe(out);
}

/** Faults in a laid-out boxes diagram (there should be none: this guards the layout engine) */
export function lintBoxes(l: BoxesLayout): Problem[] {
  const out: Problem[] = [];
  const box = (n: BoxesLayout["nodes"][number]): Box => ({ x0: n.x, y0: n.y, x1: n.x + n.w, y1: n.y + n.h });
  const contains = (a: Box, b: Box) => within(b, a);
  for (let a = 0; a < l.nodes.length; a++)
    for (let b = a + 1; b < l.nodes.length; b++) {
      const A = box(l.nodes[a]);
      const B = box(l.nodes[b]);
      if (clash(A, B) && !contains(A, B) && !contains(B, A)) out.push({ code: "box-overlap", serious: true, say: `"${l.nodes[a].lines.join(" ")}" and "${l.nodes[b].lines.join(" ")}" overlap` });
    }
  const labels = l.edges.filter((e) => e.label).map((e) => ({ e, b: e.label!.box }));
  for (let a = 0; a < labels.length; a++)
    for (let b = a + 1; b < labels.length; b++)
      if (clash(labels[a].b, labels[b].b)) out.push({ code: "overlap", serious: true, say: `"${labels[a].e.label!.lines.join(" ")}" and "${labels[b].e.label!.lines.join(" ")}" overlap` });
  for (const { e, b } of labels)
    for (const n of l.nodes) {
      const B = n.holder ? { ...box(n), y1: n.y + 22 } : box(n);
      if (clash(b, B) && !(n.holder && within(b, box(n)) && b.y0 > n.y + 22)) out.push({ code: "label-on-edge", serious: true, say: `"${e.label!.lines.join(" ")}" is on top of "${n.lines.join(" ")}"` });
    }
  // An arrow passing through a box that isn't one of its ends (or a box holding one of its ends)
  for (const e of l.edges) {
    for (let s = 0; s + 1 < e.points.length; s++) {
      const [p, q] = [e.points[s], e.points[s + 1]];
      for (const n of l.nodes) {
        if (n.holder) continue;
        const B = { x0: n.x + 2, y0: n.y + 2, x1: n.x + n.w - 2, y1: n.y + n.h - 2 };
        let crosses = false;
        for (let t = 0.04; t < 0.97; t += 0.04) if (inside(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, B)) crosses = true;
        if (crosses) out.push({ code: "through-box", serious: true, say: `an arrow runs through "${n.lines.join(" ")}"` });
      }
    }
  }
  return dedupe(out);
}

const dedupe = (ps: Problem[]) => ps.filter((p, i) => ps.findIndex((q) => q.say === p.say) === i);
/** Only the faults bad enough to redraw or hide the drawing */
export const serious = (ps: Problem[]) => ps.filter((p) => p.serious);
