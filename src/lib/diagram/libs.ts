/*
 * Diagrams drawn by real libraries, in the formats models already write well:
 *   mermaid   Mermaid (MIT): flowcharts, cycles, systems, sequences, timelines, mind maps, simple charts
 *   jsxgraph  JSXGraph (MIT): geometry, forces and vectors, graphs of functions, written in its JessieCode
 *   molecule  smiles-drawer (MIT): a molecule from its SMILES string ("CCO" is ethanol)
 * The libraries are loaded only when a diagram needs them (they're large) and only in the browser.
 * diagramFaults() draws a diagram off screen and reports what's wrong (bad code, words on words, a line
 * through words) so a lesson can ask for one redraw before anyone sees it.
 */
import type { Diagram } from "@/types";

export const LIB_TYPES = ["mermaid", "jsxgraph", "molecule"] as const;
export type LibType = (typeof LIB_TYPES)[number];
export const isLibType = (t: string): t is LibType => (LIB_TYPES as readonly string[]).includes(t);

// ---------- colours, from the app's ink tokens (rich.css), as real colour values ----------

export type Ink = { surface: string; sunk: string; line: string; text: string; body: string; muted: string; ink: string; font: string };

export function readInk(): Ink {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    surface: v("--ink-surface", "#ffffff"),
    sunk: v("--ink-sunk", "#f2f3f1"),
    line: v("--ink-line", "#e1e3e0"),
    text: v("--ink-text", "#1d2124"),
    body: v("--ink-body", "#4a5055"),
    muted: v("--ink-muted", "#6b7075"),
    ink: v("--ink-ink", "#3a3631"),
    font: getComputedStyle(document.body).fontFamily || "system-ui, sans-serif",
  };
}

export const isDark = () => document.documentElement.classList.contains("dark");

// ---------- Mermaid ----------

let renders = 0;

/** Mermaid code → SVG markup, themed with the app's ink. Throws Mermaid's own error on bad code. */
export async function renderMermaid(code: string, ink: Ink): Promise<string> {
  const mermaid = (await import("mermaid")).default;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "base",
    fontFamily: ink.font,
    themeVariables: {
      fontFamily: ink.font,
      fontSize: "14px",
      background: ink.sunk,
      primaryColor: ink.surface,
      primaryTextColor: ink.text,
      primaryBorderColor: ink.ink,
      secondaryColor: ink.sunk,
      secondaryTextColor: ink.text,
      secondaryBorderColor: ink.ink,
      tertiaryColor: ink.surface,
      tertiaryTextColor: ink.text,
      tertiaryBorderColor: ink.ink,
      lineColor: ink.ink,
      textColor: ink.text,
      edgeLabelBackground: ink.sunk,
      clusterBkg: ink.sunk,
      clusterBorder: ink.muted,
      noteBkgColor: ink.surface,
      noteTextColor: ink.text,
      noteBorderColor: ink.muted,
      actorBkg: ink.surface,
      actorBorder: ink.ink,
      actorTextColor: ink.text,
      signalColor: ink.ink,
      signalTextColor: ink.text,
      labelBoxBkgColor: ink.surface,
      labelBoxBorderColor: ink.ink,
      labelTextColor: ink.text,
      cScale0: ink.surface,
      cScale1: ink.sunk,
      cScale2: ink.surface,
      pie1: ink.ink,
      pie2: ink.muted,
      pie3: ink.line,
      pieStrokeColor: ink.surface,
      pieSectionTextColor: ink.surface,
    },
    flowchart: { htmlLabels: false, curve: "basis", padding: 12 },
  });
  await mermaid.parse(code);
  const { svg } = await mermaid.render(`mmd-${Date.now().toString(36)}-${renders++}`, code);
  return svg;
}

// ---------- JSXGraph ----------

type JXGBoard = {
  jc: { parse: (code: string) => unknown };
  objectsList: JXGElement[];
  suspendUpdate: () => void;
  unsuspendUpdate: () => void;
  setBoundingBox: (b: [number, number, number, number], keep?: boolean) => void;
  resizeContainer: (w: number, h: number, dontSet?: boolean, dontSetBox?: boolean) => void;
  fullUpdate: () => void;
  containerObj: HTMLElement;
};
type JXGElement = {
  elementClass: number;
  elType: string;
  visProp: Record<string, unknown>;
  rendNode?: Element;
  label?: JXGElement;
  X?: () => number;
  Y?: () => number;
  Radius?: () => number;
  center?: JXGElement;
  point1?: JXGElement;
  point2?: JXGElement;
  points?: { usrCoords: number[]; scrCoords: number[] }[];
  coords?: { usrCoords: number[]; scrCoords: number[] };
  plaintext?: string;
  htmlStr?: string;
};
type JXGLib = {
  JSXGraph: { initBoard: (el: HTMLElement, attr: Record<string, unknown>) => JXGBoard; freeBoard: (b: JXGBoard) => void };
  Options: Record<string, Record<string, unknown>>;
  OBJECT_CLASS_POINT: number;
  OBJECT_CLASS_LINE: number;
  OBJECT_CLASS_CIRCLE: number;
  OBJECT_CLASS_CURVE: number;
  OBJECT_CLASS_TEXT: number;
};

let jxg: Promise<JXGLib> | null = null;
const loadJXG = () => (jxg ||= import("jsxgraph").then((m) => m.default as unknown as JXGLib));

/** Ink for every kind of element: no library blues and reds */
function themeJXG(JXG: JXGLib, ink: Ink) {
  const O = JXG.Options;
  const set = (k: string, v: Record<string, unknown>) => (O[k] = { ...(O[k] || {}), ...v });
  set("elements", { strokeColor: ink.ink, fillColor: "none", highlightStrokeColor: ink.ink, highlightFillColor: "none", strokeWidth: 2, highlight: false, fixed: true });
  for (const k of ["line", "segment", "arrow", "circle", "curve", "functiongraph", "angle", "arc", "sector", "ellipse"]) set(k, { strokeColor: ink.ink, highlightStrokeColor: ink.ink, strokeWidth: 2 });
  set("point", { strokeColor: ink.ink, fillColor: ink.ink, highlightStrokeColor: ink.ink, highlightFillColor: ink.ink, size: 2, face: "o", showInfobox: false });
  set("polygon", { fillColor: ink.surface, highlightFillColor: ink.surface, fillOpacity: 1, highlightFillOpacity: 1 });
  set("angle", { fillColor: ink.line, fillOpacity: 0.6, highlightFillColor: ink.line });
  set("sector", { fillColor: ink.line, fillOpacity: 0.6 });
  set("text", { strokeColor: ink.text, highlightStrokeColor: ink.text, fontSize: 14, cssStyle: `font-family: ${ink.font}`, highlightCssStyle: `font-family: ${ink.font}` });
  set("label", { strokeColor: ink.text, highlightStrokeColor: ink.text, fontSize: 14, cssStyle: `font-family: ${ink.font}`, highlightCssStyle: `font-family: ${ink.font}` });
  set("axis", { strokeColor: ink.muted, highlightStrokeColor: ink.muted, strokeWidth: 1 });
  set("ticks", { strokeColor: ink.line, label: { strokeColor: ink.muted, fontSize: 12 } });
}

const BOARD = { axis: false, grid: false, showCopyright: false, showNavigation: false, showInfobox: false, pan: { enabled: false }, zoom: { enabled: false, wheel: false }, keepAspectRatio: true, renderer: "svg" };

/**
 * Draw JessieCode into `el` (already sized to `width`), then fit the view to what was drawn: everything
 * visible, nothing cut off, the same scale on both axes, a sensible height. Throws JessieCode's error on bad code.
 */
export async function drawBoard(el: HTMLDivElement, code: string, ink: Ink, width: number): Promise<{ board: JXGBoard; free: () => void }> {
  const JXG = await loadJXG();
  themeJXG(JXG, ink);
  el.style.width = `${width}px`;
  el.style.height = `${Math.round(width * 0.7)}px`;
  const axes = /\baxis\s*\(/.test(code);
  const board = JXG.JSXGraph.initBoard(el, { ...BOARD, keepAspectRatio: !axes, boundingbox: [-10, 10, 10, -10] });
  const free = () => JXG.JSXGraph.freeBoard(board);
  try {
    board.suspendUpdate();
    board.jc.parse(code);
    board.unsuspendUpdate();
  } catch (e) {
    free();
    throw e;
  }
  // First fit: from the geometry (points, circles, curves, where texts start)
  const xs: number[] = [];
  const ys: number[] = [];
  const tickLabels = new Set(board.objectsList.flatMap((o) => (o.elType === "ticks" ? ((o as unknown as { labels?: JXGElement[] }).labels || []) : [])));
  const add = (x: number, y: number) => {
    if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e4 && Math.abs(y) < 1e4) {
      xs.push(x);
      ys.push(y);
    }
  };
  for (const o of board.objectsList) {
    if (o.elType === "axis" || o.elType === "ticks") continue;
    if (o.elementClass === JXG.OBJECT_CLASS_POINT && o.X && o.Y) add(o.X(), o.Y());
    else if (o.elementClass === JXG.OBJECT_CLASS_CIRCLE && o.center?.X && o.center.Y && o.Radius) {
      const r = o.Radius();
      add(o.center.X() - r, o.center.Y() - r);
      add(o.center.X() + r, o.center.Y() + r);
    } else if (o.elementClass === JXG.OBJECT_CLASS_TEXT && o.X && o.Y && !tickLabels.has(o)) add(o.X(), o.Y());
    else if (o.elementClass === JXG.OBJECT_CLASS_CURVE && o.points) for (const p of o.points) add(p.usrCoords[1], p.usrCoords[2]);
  }
  if (!xs.length) {
    free();
    throw new Error("nothing was drawn");
  }
  // Graphs (anything with axes) scale each axis to fill a landscape view; drawings keep one scale on both
  // axes (a circle stays round) and are never taller than MAX_H: a tall drawing is drawn narrower instead
  const MAX_H = 380;
  const fit = (x0: number, x1: number, y0: number, y1: number) => {
    const dx = Math.max(x1 - x0, 1e-3);
    const dy = Math.max(y1 - y0, 1e-3);
    let w = width;
    let h: number;
    if (axes) h = Math.round(Math.min(MAX_H, width * 0.62));
    else {
      h = Math.round(Math.max(width * 0.4, (width * dy) / dx));
      if (h > MAX_H) {
        h = MAX_H;
        w = Math.round(Math.max(Math.min(width, 280), (MAX_H * dx) / dy));
      }
    }
    const sx = axes ? w / dx : Math.min(w / dx, h / dy);
    const sy = axes ? h / dy : sx;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    board.resizeContainer(w, h, false, true);
    board.setBoundingBox([cx - w / sx / 2, cy + h / sy / 2, cx + w / sx / 2, cy - h / sy / 2], !axes);
    board.fullUpdate();
    return { cx, cy, sx, sy, w, h };
  };
  const pad = (a: number[]) => Math.max((Math.max(...a) - Math.min(...a)) * 0.12, 0.5);
  let v = fit(Math.min(...xs) - pad(xs), Math.max(...xs) + pad(xs), Math.min(...ys) - pad(ys), Math.max(...ys) + pad(ys));
  // Second fit: grow the view so every word fits inside it
  const host = el.getBoundingClientRect();
  let [l, t, r, b] = [0, 0, v.w, v.h];
  for (const tx of texts(board, JXG)) {
    const q = tx.getBoundingClientRect();
    l = Math.min(l, q.left - host.left - 8);
    t = Math.min(t, q.top - host.top - 8);
    r = Math.max(r, q.right - host.left + 8);
    b = Math.max(b, q.bottom - host.top + 8);
  }
  if (l < 0 || t < 0 || r > v.w || b > v.h) {
    const toX = (px: number) => v.cx + (px - v.w / 2) / v.sx;
    const toY = (py: number) => v.cy - (py - v.h / 2) / v.sy;
    v = fit(toX(l), toX(r), toY(b), toY(t));
  }
  return { board, free };
}

/** The visible words on a board: texts and the labels of named points */
function texts(board: JXGBoard, JXG: JXGLib): Element[] {
  const out: Element[] = [];
  // The numbers along an axis belong to the axis, not to the drawing
  const ticks = new Set(board.objectsList.flatMap((o) => (o.elType === "ticks" ? ((o as unknown as { labels?: JXGElement[] }).labels || []) : [])));
  for (const o of board.objectsList) {
    if (o.elType === "axis" || o.elType === "ticks" || ticks.has(o) || o.visProp.visible === false) continue;
    if (o.elementClass === JXG.OBJECT_CLASS_TEXT && o.rendNode && o.elType !== "label") out.push(o.rendNode);
    if (o.label && o.label.visProp.visible !== false && o.visProp.withlabel !== false && o.label.rendNode) out.push(o.label.rendNode);
  }
  return [...new Set(out)].filter((n) => (n.textContent || "").trim());
}

/** What's wrong with a drawn board, in words the model can act on */
export function boardFaults(board: JXGBoard, JXG: JXGLib): string[] {
  const host = board.containerObj.getBoundingClientRect();
  const words = texts(board, JXG).map((n) => {
    const q = n.getBoundingClientRect();
    return { text: (n.textContent || "").trim(), x0: q.left - host.left, y0: q.top - host.top, x1: q.right - host.left, y1: q.bottom - host.top };
  });
  const out: string[] = [];
  const area = (a: (typeof words)[number], b: (typeof words)[number]) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  for (let i = 0; i < words.length; i++)
    for (let j = i + 1; j < words.length; j++) if (area(words[i], words[j]) > 8) out.push(`"${words[i].text}" and "${words[j].text}" are written on top of each other; move one of them`);
  const inBox = (x: number, y: number, w: (typeof words)[number]) => x > w.x0 + 2 && x < w.x1 - 2 && y > w.y0 + 2 && y < w.y1 - 2;
  for (const o of board.objectsList) {
    if (o.elType === "axis" || o.elType === "ticks" || o.visProp.visible === false) continue;
    // Lines, segments and arrows (finite ones) drawn across words
    if (o.elementClass === JXG.OBJECT_CLASS_LINE && o.point1?.coords && o.point2?.coords && !o.visProp.straightfirst && !o.visProp.straightlast) {
      const [, x1, y1] = o.point1.coords.scrCoords;
      const [, x2, y2] = o.point2.coords.scrCoords;
      for (const w of words) {
        let over = false;
        for (let t = 0; t <= 1; t += 0.02) if (inBox(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, w)) over = true;
        if (over) out.push(`a ${o.elType === "arrow" ? "arrow" : "line"} is drawn through the words "${w.text}"; put the words beside it`);
      }
    }
    // Words half in, half out of a circle
    if (o.elementClass === JXG.OBJECT_CLASS_CIRCLE && o.center?.coords && o.Radius) {
      const [, cx, cy] = o.center.coords.scrCoords;
      const r = Math.abs(o.Radius() * (board as unknown as { unitX: number }).unitX);
      for (const w of words) {
        const d = [
          [w.x0, w.y0],
          [w.x1, w.y0],
          [w.x0, w.y1],
          [w.x1, w.y1],
        ].map(([x, y]) => Math.hypot(x - cx, y - cy) - r);
        if (d.some((x) => x < -3) && d.some((x) => x > 3)) out.push(`the words "${w.text}" sit across the edge of a circle; put them fully inside or outside`);
      }
    }
  }
  return [...new Set(out)];
}

// ---------- molecules ----------

type SD = { parse: (s: string, ok: (tree: unknown) => void, err?: (e: unknown) => void) => void; SvgDrawer: new (o: Record<string, unknown>) => { draw: (tree: unknown, target: SVGSVGElement, theme: string) => void } };
const loadSD = () => import("smiles-drawer").then((m) => ((m as { default?: SD }).default || m) as SD);

export function parseSmiles(sd: SD, smiles: string): Promise<unknown> {
  return new Promise((resolve, reject) => sd.parse(smiles, resolve, (e) => reject(e instanceof Error ? e : new Error(String(e)))));
}

/** Draw a molecule into an <svg>; throws when the SMILES string isn't a molecule */
export async function drawMolecule(svg: SVGSVGElement, smiles: string, dark: boolean, width: number): Promise<void> {
  const sd = await loadSD();
  const tree = await parseSmiles(sd, smiles);
  const h = Math.round(width * 0.62);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(h));
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  new sd.SvgDrawer({ width, height: h, bondThickness: 1.2, fontSizeLarge: 13, fontSizeSmall: 9, padding: 16, compactDrawing: false }).draw(tree, svg, dark ? "dark" : "light");
  svg.style.background = "transparent";
}

// ---------- the check used before a lesson shows a diagram ----------

/** Draw the diagram off screen (phone and desktop widths) and list its faults; [] when it's fine */
export async function diagramFaults(d: Diagram): Promise<string[]> {
  if (typeof document === "undefined" || !d.code || !isLibType(d.type)) return [];
  const ink = readInk();
  if (d.type === "mermaid") {
    try {
      await renderMermaid(d.code, ink);
      return [];
    } catch (e) {
      return [`the Mermaid code doesn't work: ${(e instanceof Error ? e.message : String(e)).split("\n").slice(0, 3).join(" ")}`];
    }
  }
  if (d.type === "molecule") {
    try {
      await parseSmiles(await loadSD(), d.code.trim());
      return [];
    } catch (e) {
      return [`"${d.code}" isn't a valid SMILES string: ${e instanceof Error ? e.message : String(e)}`];
    }
  }
  const JXG = await loadJXG();
  const faults: string[] = [];
  for (const width of [340, 640]) {
    const el = document.createElement("div");
    el.style.cssText = "position:fixed;left:-10000px;top:0;";
    document.body.appendChild(el);
    try {
      const { board, free } = await drawBoard(el, d.code, ink, width);
      faults.push(...boardFaults(board, JXG).map((f) => (width < 400 ? `on a phone, ${f}` : f)));
      free();
    } catch (e) {
      faults.push(`the JSXGraph code doesn't run: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      el.remove();
    }
    if (faults.length) break;
  }
  return [...new Set(faults)];
}

export { loadJXG };
