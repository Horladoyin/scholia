/*
 * "Boxes" diagrams: the model says what the things are and how they connect; this file decides where
 * everything goes. Nothing the model writes is a position, so a box can't be too small for its words,
 * off the canvas, or on top of another box or label.
 *
 * The model writes one line per fact:
 *   Server: holds the website files          a box, with an optional short note
 *   Chip { Transistor, Resistor, Diode }      boxes drawn inside another box
 *   Server -> Router 1: packet A              an arrow with a label (also <-, <-> and -- for a plain line)
 *   Input -> CPU -> Output                    a chain
 *   direction down                            optional: which way the main flow runs
 *
 * The layout is a small layered drawing (the Sugiyama method used by Graphviz and Mermaid, cut down for
 * diagrams of at most 14 boxes): boxes are sized from their words, put in layers along the arrows,
 * ordered to reduce crossings, and the gap between layers is made wide enough for the arrow labels in it.
 * Pure functions, no React or DOM, so scripts/test-diagrams.ts can check them.
 */
import type { BoxesSpec } from "../../types";
import type { Box } from "./sketch";

// ---------- reading the model's lines ----------

const MAX_NODES = 14;
const MAX_EDGES = 18;
const ARROW = /\s*(<->|<-->|->|-->|<-|<--|--|→|←|↔|—>|=>)\s*/;

const tidy = (s: string, n: number) => {
  const t = s
    .replace(/^["'`*\s]+|["'`*\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** The model's lines → boxes and connections, or null when there isn't a diagram in them */
export function parseBoxes(lines: string[]): BoxesSpec | null {
  const nodes: BoxesSpec["nodes"] = [];
  const edges: BoxesSpec["edges"] = [];
  const index = new Map<string, number>();
  let dir: BoxesSpec["dir"];

  const node = (raw: string): number | null => {
    const [name, ...rest] = raw.split(":");
    const label = tidy(name, 32);
    if (!label || /^[-–—>|<.]+$/.test(label)) return null;
    const key = label.toLowerCase();
    const note = tidy(rest.join(":"), 48);
    let i = index.get(key);
    if (i === undefined) {
      if (nodes.length >= MAX_NODES) return null;
      i = nodes.length;
      nodes.push(note ? { label, note } : { label });
      index.set(key, i);
    } else if (note && !nodes[i].note) nodes[i].note = note;
    return i;
  };
  const isAncestor = (a: number, b: number) => {
    for (let p = nodes[b].parent, n = 0; p !== undefined && n < 20; p = nodes[p].parent, n++) if (p === a) return true;
    return false;
  };

  for (const raw of lines) {
    const line = String(raw || "").trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    const d = /^direction\s+(right|left|down|up)\b/i.exec(line);
    if (d) {
      dir = /right|left/i.test(d[1]) ? "right" : "down";
      continue;
    }
    // A box with boxes inside it: "Chip { A, B, C }"
    const g = /^(.+?)\s*[{[(]\s*(.*?)\s*[}\])]\s*$/.exec(line);
    if (g && !ARROW.test(g[1])) {
      const parent = node(g[1]);
      if (parent === null) continue;
      for (const m of g[2].split(/[,;]/)) {
        const child = node(m);
        if (child === null || child === parent || isAncestor(child, parent)) continue;
        nodes[child].parent = parent;
      }
      continue;
    }
    // Connections: "A -> B: label", "A -- B", "A -> B -> C"
    const bits = line.split(ARROW);
    if (bits.length >= 3) {
      // The label is whatever follows the first ":" after the last box
      const last = bits[bits.length - 1];
      const colon = last.indexOf(":");
      const label = colon >= 0 ? tidy(last.slice(colon + 1), 28) : "";
      bits[bits.length - 1] = colon >= 0 ? last.slice(0, colon) : last;
      for (let k = 0; k + 2 < bits.length; k += 2) {
        const a = node(bits[k]);
        const b = node(bits[k + 2]);
        if (a === null || b === null || a === b || edges.length >= MAX_EDGES) continue;
        const op = bits[k + 1];
        const kind = /<->|<-->|↔/.test(op) ? "both" : /^(--|—)$/.test(op.trim()) ? "line" : "arrow";
        const [from, to] = /^(<-|<--|←)$/.test(op.trim()) ? [b, a] : [a, b];
        if (edges.some((e) => e.from === from && e.to === to)) continue;
        const isLast = k + 2 === bits.length - 1;
        edges.push(isLast && label ? { from, to, kind, label } : { from, to, kind });
      }
      continue;
    }
    node(line);
  }
  const grouped = nodes.some((n) => n.parent !== undefined);
  if (nodes.length < 2 || (!edges.length && !grouped)) return null;
  return dir ? { dir, nodes, edges } : { nodes, edges };
}

// ---------- measuring words ----------

export const FS = 13; // box label
export const FSN = 11.5; // box note
export const FSE = 11.5; // arrow label
const LH = 16;
const LHN = 14;
const LHE = 14;
/** Average glyph width as a share of the font size (set for a wide face, so labels never overflow) */
const CW = 0.6;
const PADX = 10;
const PADY = 8;
const GAP = 18; // between boxes in one layer
const RGAP = 38; // between layers, before arrow labels need more
const GPAD = 10; // inside a box that holds boxes
const GHEAD = 22; // that box's own label

const textW = (s: string, fs: number) => s.length * fs * CW;

/** Words wrapped to at most `max` characters a line, `rows` lines (the last one ends in … if cut) */
function wrapWords(text: string, max: number, rows = 3): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const word = w.length > max ? `${w.slice(0, max - 1)}…` : w;
    if (cur && `${cur} ${word}`.length > max) {
      out.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) out.push(cur);
  if (out.length > rows) {
    const keep = out.slice(0, rows);
    keep[rows - 1] = `${keep[rows - 1].replace(/…$/, "").slice(0, max - 1)}…`;
    return keep;
  }
  return out;
}

// ---------- the drawing it produces ----------

type BoxNode = { i: number; x: number; y: number; w: number; h: number; lines: string[]; note: string[]; holder: boolean };
type BoxEdge = { i: number; kind: "arrow" | "both" | "line"; points: [number, number][]; label?: { x: number; y: number; lines: string[]; box: Box } };
export type BoxesLayout = { w: number; h: number; nodes: BoxNode[]; edges: BoxEdge[] };

type Size = { w: number; h: number };
type Placed = { w: number; h: number; at: Map<number, { x: number; y: number }>; dummies: Map<number, [number, number][]>; gapOf: Map<number, number>; dir: "right" | "down" };

/**
 * Lay a boxes diagram out to fit `maxW` wide (it may come out wider when it can't fit; the SVG then scales).
 */
export function layoutBoxes(spec: BoxesSpec, maxW: number): BoxesLayout {
  // When arrow labels can't all find a free spot, spread the boxes out a little and try again
  let best = layoutOnce(spec, maxW, 0);
  for (let spread = 1; spread <= 3 && best.crowded; spread++) best = layoutOnce(spec, maxW, spread);
  return best.layout;
}

function layoutOnce(spec: BoxesSpec, maxW: number, spread: number): { layout: BoxesLayout; crowded: boolean } {
  const gap = GAP + spread * 16;
  const rgap = RGAP + spread * 18;
  let crowded = false;
  const n = spec.nodes.length;
  const kids = (p: number | undefined) => spec.nodes.map((x, i) => (x.parent === p ? i : -1)).filter((i) => i >= 0);
  const holder = spec.nodes.map((_, i) => kids(i).length > 0);
  const maxNodeW = Math.max(90, Math.min(170, maxW * 0.4));
  const lineChars = Math.floor((maxNodeW - 2 * PADX) / (FS * CW));

  // Each plain box's words and size
  const words = spec.nodes.map((x) => ({
    lines: wrapWords(x.label, lineChars, 3),
    note: x.note ? wrapWords(x.note, Math.floor((maxNodeW - 2 * PADX) / (FSN * CW)), 2) : [],
  }));
  const leafSize = (i: number): Size => {
    const { lines, note } = words[i];
    const w = Math.max(64, ...lines.map((l) => textW(l, FS) + 2 * PADX), ...note.map((l) => textW(l, FSN) + 2 * PADX));
    const h = lines.length * LH + (note.length ? 4 + note.length * LHN : 0) + 2 * PADY;
    return { w: Math.ceil(w), h: Math.ceil(h) };
  };

  // Which of `members` holds node i (or is i): connections are drawn between members at each level
  const ancestorIn = (i: number, members: Set<number>) => {
    for (let p: number | undefined = i, k = 0; p !== undefined && k < 20; p = spec.nodes[p].parent, k++) if (members.has(p)) return p;
    return -1;
  };

  const sizes = new Map<number, Size>();
  const inner = new Map<number, Placed>(); // a holder's own layout of what's inside it

  /** Lay out boxes that share a parent; returns their positions relative to the group's top-left */
  function cluster(members: number[], availW: number, depth: number): Placed {
    // Holders first: their size comes from what's inside them
    for (const m of members) {
      if (holder[m] && depth < 3) {
        const p = cluster(kids(m), availW - 2 * GPAD, depth + 1);
        inner.set(m, p);
        const head = textW(words[m].lines.join(" "), FS) + 2 * PADX;
        sizes.set(m, { w: Math.ceil(Math.max(p.w + 2 * GPAD, head, 80)), h: Math.ceil(GHEAD + p.h + GPAD) });
      } else sizes.set(m, leafSize(m));
    }
    const set = new Set(members);
    // Connections at this level (each end lifted to the member that holds it)
    const links: { e: number; a: number; b: number }[] = [];
    spec.edges.forEach((e, k) => {
      const a = ancestorIn(e.from, set);
      const b = ancestorIn(e.to, set);
      if (a >= 0 && b >= 0 && a !== b && !links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) links.push({ e: k, a, b });
    });
    if (!links.length) return grid(members, availW);
    return layered(members, links, availW, depth);
  }

  /** No connections: rows of boxes, wrapped to the width */
  function grid(members: number[], availW: number): Placed {
    const at = new Map<number, { x: number; y: number }>();
    const rows: number[][] = [[]];
    let rowW = 0;
    for (const m of members) {
      const w = sizes.get(m)!.w;
      if (rows[rows.length - 1].length && rowW + gap + w > availW) {
        rows.push([]);
        rowW = 0;
      }
      rowW += (rows[rows.length - 1].length ? gap : 0) + w;
      rows[rows.length - 1].push(m);
    }
    const widths = rows.map((r) => r.reduce((s, m) => s + sizes.get(m)!.w, 0) + gap * (r.length - 1));
    const W = Math.max(...widths);
    let y = 0;
    rows.forEach((r, k) => {
      const hRow = Math.max(...r.map((m) => sizes.get(m)!.h));
      let x = (W - widths[k]) / 2;
      for (const m of r) {
        const s = sizes.get(m)!;
        at.set(m, { x, y: y + (hRow - s.h) / 2 });
        x += s.w + gap;
      }
      y += hRow + gap;
    });
    return { w: W, h: y - gap, at, dummies: new Map(), gapOf: new Map(), dir: "right" };
  }

  /** Connected boxes: layers along the arrows */
  function layered(members: number[], links: { e: number; a: number; b: number }[], availW: number, depth: number): Placed {
    // 1. Break cycles: an arrow back to a box already on the current path is laid out reversed
    const out = new Map<number, number[]>(members.map((m) => [m, []]));
    for (const l of links) out.get(l.a)!.push(l.b);
    const state = new Map<number, number>();
    const back = new Set<string>();
    const visit = (u: number) => {
      state.set(u, 1);
      for (const v of out.get(u)!) {
        if (state.get(v) === 1) back.add(`${u}>${v}`);
        else if (!state.get(v)) visit(v);
      }
      state.set(u, 2);
    };
    for (const m of members) if (!state.get(m)) visit(m);
    const dag = links.map((l) => (back.has(`${l.a}>${l.b}`) ? { ...l, a: l.b, b: l.a, rev: true } : { ...l, rev: false }));

    // 2. Layers: the longest path from a box nothing points to
    const rank = new Map<number, number>(members.map((m) => [m, 0]));
    for (let pass = 0; pass < members.length; pass++) {
      let moved = false;
      for (const l of dag) {
        if (rank.get(l.b)! < rank.get(l.a)! + 1) {
          rank.set(l.b, rank.get(l.a)! + 1);
          moved = true;
        }
      }
      if (!moved) break;
    }
    // Pull boxes with only outgoing arrows next to what they point at (shorter arrows)
    for (const m of members) {
      const outs = dag.filter((l) => l.a === m).map((l) => rank.get(l.b)!);
      const ins = dag.filter((l) => l.b === m);
      if (outs.length && !ins.length) rank.set(m, Math.min(...outs) - 1);
    }
    const connected = new Set(dag.flatMap((l) => [l.a, l.b]));
    const top = Math.max(...members.filter((m) => connected.has(m)).map((m) => rank.get(m)!));
    // Boxes with no connection here sit in the last layer
    for (const m of members) if (!connected.has(m)) rank.set(m, top);

    // 3. Long arrows get a waypoint in every layer they cross, so they go round boxes, not through them
    let nextDummy = -1;
    const dummyOf = new Map<number, number[]>(); // link index → waypoints
    const order: number[][] = Array.from({ length: top + 1 }, () => []);
    for (const m of members) order[rank.get(m)!].push(m);
    const dummySize = new Map<number, Size>();
    dag.forEach((l, k) => {
      const ra = rank.get(l.a)!;
      const rb = rank.get(l.b)!;
      const way: number[] = [];
      for (let r = ra + 1; r < rb; r++) {
        const id = nextDummy--;
        dummySize.set(id, { w: 2, h: 2 });
        order[r].push(id);
        rank.set(id, r);
        way.push(id);
      }
      dummyOf.set(k, way);
    });
    const size = (id: number) => (id < 0 ? dummySize.get(id)! : sizes.get(id)!);

    // 4. Order inside each layer: the average place of what it connects to (a few sweeps both ways)
    const neighbours = (id: number, up: boolean) => {
      const res: number[] = [];
      dag.forEach((l, k) => {
        const chain = [l.a, ...dummyOf.get(k)!, l.b];
        const at = chain.indexOf(id);
        if (at < 0) return;
        const other = up ? chain[at - 1] : chain[at + 1];
        if (other !== undefined) res.push(other);
      });
      return res;
    };
    for (let sweep = 0; sweep < 6; sweep++) {
      const down = sweep % 2 === 0;
      const ranks = down ? order.map((_, r) => r).slice(1) : order.map((_, r) => r).slice(0, -1).reverse();
      for (const r of ranks) {
        const ref = order[down ? r - 1 : r + 1];
        const score = new Map<number, number>();
        order[r].forEach((id, k) => {
          const ns = neighbours(id, down).map((o) => ref.indexOf(o)).filter((x) => x >= 0);
          score.set(id, ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : k);
        });
        order[r].sort((a, b) => score.get(a)! - score.get(b)!);
      }
    }

    // 5. Which way: along the arrows to the right when it fits, otherwise down
    const labelSize = (k: number): Size => {
      const text = spec.edges[dag[k].e].label;
      if (!text) return { w: 0, h: 0 };
      const lines = wrapWords(text, 16, 2);
      return { w: Math.max(...lines.map((l) => textW(l, FSE))) + 10, h: lines.length * LHE + 4 };
    };
    // The gap after layer r is wide enough for the labels of arrows that start in it
    const gapFor = (r: number, dir: "right" | "down") => {
      let need = rgap;
      dag.forEach((l, k) => {
        const ra = Math.min(rank.get(l.a)!, rank.get(l.b)!);
        if (ra !== r) return;
        const s = labelSize(k);
        if (!s.w) return;
        need = Math.max(need, dir === "right" ? s.w + 22 : s.h + 22);
      });
      return need;
    };
    const along = (dir: "right" | "down") =>
      order.reduce((sum, ids, r) => sum + Math.max(...ids.map((id) => (dir === "right" ? size(id).w : size(id).h))) + (r < order.length - 1 ? gapFor(r, dir) : 0), 0);
    const across = (dir: "right" | "down") =>
      Math.max(...order.map((ids) => ids.reduce((s, id) => s + (dir === "right" ? size(id).h : size(id).w), 0) + gap * (ids.length - 1)));
    let dir: "right" | "down" = spec.dir || (order.length <= 4 ? "right" : "down");
    if (depth > 0 && !spec.dir) dir = along("right") <= availW ? "right" : "down";
    if (dir === "right" && along("right") > availW) dir = "down";
    if (dir === "down" && across("down") > availW && along("right") <= availW) dir = "right";

    // 6. Positions: layers one after another; inside a layer, each box as near as it can get to the
    //    middle of what it connects to in the layer before, without touching its neighbours
    const at = new Map<number, { x: number; y: number }>();
    const thick = (id: number) => (dir === "right" ? size(id).w : size(id).h);
    const breadth = (id: number) => (dir === "right" ? size(id).h : size(id).w);
    const mid = new Map<number, number>(); // centre across the flow
    const gapOf = new Map<number, number>(); // where each gap starts along the flow, by layer
    let pos = 0;
    const layerStart: number[] = [];
    order.forEach((ids, r) => {
      layerStart[r] = pos;
      const t = Math.max(...ids.map(thick));
      // Wanted centres
      const want = ids.map((id, k) => {
        const ns = neighbours(id, true).filter((o) => mid.has(o));
        if (!ns.length || r === 0) return null;
        return ns.reduce((s, o) => s + mid.get(o)!, 0) / ns.length + k * 0.001;
      });
      // Pack in order: never closer than gap
      const total = ids.reduce((s, id) => s + breadth(id), 0) + gap * (ids.length - 1);
      let cursor = -total / 2;
      const placed: number[] = [];
      ids.forEach((id, k) => {
        const b = breadth(id);
        const w = want[k];
        const start = w === null ? cursor : Math.max(cursor, w - b / 2);
        placed.push(start + b / 2);
        cursor = start + b + gap;
      });
      // Then slide the whole layer so it sits as near its wanted places as it can on average
      const wanted = placed.map((p, k) => (want[k] === null ? null : want[k]! - p)).filter((d): d is number => d !== null);
      const shift = wanted.length ? wanted.reduce((a, b) => a + b, 0) / wanted.length : 0;
      ids.forEach((id, k) => mid.set(id, placed[k] + shift));
      ids.forEach((id) => {
        const c = mid.get(id)!;
        const a0 = pos + (t - thick(id)) / 2;
        at.set(id, dir === "right" ? { x: a0, y: c - breadth(id) / 2 } : { x: c - breadth(id) / 2, y: a0 });
      });
      pos += t;
      gapOf.set(r, pos);
      if (r < order.length - 1) pos += gapFor(r, dir);
    });
    // Move everything so the top-left is at 0, 0
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [id, p] of at) {
      const s = size(id);
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x + s.w);
      y1 = Math.max(y1, p.y + s.h);
    }
    for (const [id, p] of at) at.set(id, { x: p.x - x0, y: p.y - y0 });
    const dummies = new Map<number, [number, number][]>();
    dag.forEach((l, k) => {
      const pts = dummyOf.get(k)!.map((id) => {
        const p = at.get(id)!;
        return [p.x + 1, p.y + 1] as [number, number];
      });
      dummies.set(l.e, l.rev ? pts.reverse() : pts);
      for (const id of dummyOf.get(k)!) at.delete(id);
    });
    const gapAbs = new Map<number, number>();
    for (const [r, g] of gapOf) gapAbs.set(r, g - (dir === "right" ? x0 : y0));
    return { w: x1 - x0, h: y1 - y0, at, dummies, gapOf: gapAbs, dir };
  }

  const roots = kids(undefined);
  const top = cluster(roots, maxW - 8, 0);

  // Absolute positions: each level is offset by the box that holds it
  const abs = new Map<number, { x: number; y: number }>();
  const wayAbs = new Map<number, [number, number][]>();
  const place = (p: Placed, ox: number, oy: number) => {
    for (const [id, q] of p.at) {
      abs.set(id, { x: ox + q.x, y: oy + q.y });
      const box = inner.get(id);
      if (box) place(box, ox + q.x + (sizes.get(id)!.w - box.w) / 2, oy + q.y + GHEAD);
    }
    for (const [e, pts] of p.dummies) if (!wayAbs.has(e)) wayAbs.set(e, pts.map(([x, y]) => [ox + x, oy + y]));
  };
  place(top, 4, 4);

  const nodes: BoxNode[] = [];
  for (let i = 0; i < n; i++) {
    const p = abs.get(i);
    const s = sizes.get(i);
    if (!p || !s) continue;
    nodes.push({ i, x: p.x, y: p.y, w: s.w, h: s.h, lines: words[i].lines, note: holder[i] ? [] : words[i].note, holder: !!inner.get(i) });
  }
  const boxOf = new Map(nodes.map((b) => [b.i, b]));

  // Arrows: from the edge of one box to the edge of the other, through any waypoints
  const clip = (b: BoxNode, tx: number, ty: number): [number, number] => {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const dx = tx - cx;
    const dy = ty - cy;
    if (!dx && !dy) return [cx, cy];
    const t = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity);
    return [cx + dx * t, cy + dy * t];
  };
  const edges: BoxEdge[] = [];
  // Arrow labels keep clear of every box, and of the label strip along the top of a box that holds boxes
  const used: Box[] = nodes.map((b) => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.holder ? b.y + GHEAD : b.y + b.h }));
  spec.edges.forEach((e, k) => {
    const a = boxOf.get(e.from);
    const b = boxOf.get(e.to);
    if (!a || !b) return;
    // An arrow into or out of the box that holds it starts at that box's label strip
    const way = wayAbs.get(k) || [];
    const first = way[0] || [b.x + b.w / 2, b.y + b.h / 2];
    const last = way[way.length - 1] || [a.x + a.w / 2, a.y + a.h / 2];
    let points: [number, number][] = [clip(a, first[0], first[1]), ...way, clip(b, last[0], last[1])];
    // Two arrows between the same boxes in opposite directions: draw them as two parallel lines
    const twin = spec.edges.some((o) => o.from === e.to && o.to === e.from);
    if (twin) {
      const [p, q] = [points[0], points[points.length - 1]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const [ox, oy] = [(-(q[1] - p[1]) / len) * 6, ((q[0] - p[0]) / len) * 6];
      points = points.map(([x, y]) => [x + ox, y + oy]);
    }
    const edge: BoxEdge = { i: k, kind: e.kind, points };
    if (e.label) {
      const lines = wrapWords(e.label, 16, 2);
      const w = Math.max(...lines.map((l) => textW(l, FSE))) + 8;
      const h = lines.length * LHE + 2;
      // On the longest straight piece, sliding along it until it touches nothing
      let best = 0;
      for (let s = 1; s < points.length - 1; s++) if (dist(points[s], points[s + 1]) > dist(points[best], points[best + 1])) best = s;
      const [p, q] = [points[best], points[best + 1]];
      let placed: { x: number; y: number; box: Box } | null = null;
      // On the line first, then beside it on either side (far enough that it clears the line)
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const [nx, ny] = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
      const side = Math.abs(nx) * (w / 2) + Math.abs(ny) * (h / 2) + 5;
      // A pair of opposite arrows: each label on the outer side of its own line
      search: for (const off of twin ? [side, 0, -side] : [0, side, -side]) {
        for (const t of [0.5, 0.38, 0.62, 0.28, 0.72]) {
          const x = p[0] + (q[0] - p[0]) * t + nx * off;
          const y = p[1] + (q[1] - p[1]) * t + ny * off;
          const box = { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
          if (!used.some((u) => overlaps(u, box))) {
            placed = { x, y, box };
            break search;
          }
        }
      }
      if (!placed) {
        crowded = true;
        const x = (p[0] + q[0]) / 2;
        const y = (p[1] + q[1]) / 2;
        placed = { x, y, box: { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 } };
      }
      used.push(placed.box);
      edge.label = { x: placed.x, y: placed.y, lines, box: placed.box };
    }
    edges.push(edge);
  });

  let W = top.w + 8;
  let H = top.h + 8;
  for (const e of edges) if (e.label) {
    W = Math.max(W, e.label.box.x1 + 4);
    H = Math.max(H, e.label.box.y1 + 4);
  }
  return { layout: { w: Math.ceil(W), h: Math.ceil(H), nodes, edges }, crowded };
}

const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The diagram as sentences, for screen readers and "Read as text" */
export function boxesWords(spec: BoxesSpec): string[] {
  const name = (i: number) => spec.nodes[i]?.label || "";
  const holds = spec.nodes
    .map((nd, i) => ({ i, kids: spec.nodes.filter((k) => k.parent === i).map((k) => k.label) }))
    .filter((x) => x.kids.length)
    .map((x) => `${name(x.i)} holds ${x.kids.join(", ")}`);
  const notes = spec.nodes.filter((nd) => nd.note).map((nd) => `${nd.label}: ${nd.note}`);
  const links = spec.edges.map((e) => `${name(e.from)} ${e.kind === "line" ? "–" : e.kind === "both" ? "↔" : "→"} ${name(e.to)}${e.label ? ` (${e.label})` : ""}`);
  return [...holds, ...notes, ...links];
}
