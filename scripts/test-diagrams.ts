/*
 * Diagram regression tests: every diagram that has gone wrong in a real lesson, plus layouts of the
 * "boxes" kind at phone and desktop widths. Each one must pass the drawing check (src/lib/diagram/lint.ts),
 * and the known-bad sketches must be caught by it. Run with `npm run test:diagrams`;
 * `npm run test:diagrams -- --gallery <file.html>` also writes the drawings out to look at.
 */
import { writeFileSync } from "node:fs";
import { parseBoxes, layoutBoxes, FS, FSN, FSE, type BoxesLayout } from "../src/lib/diagram/boxes";
import { toShapes } from "../src/lib/diagram/shapes";
import { lintBoxes, lintSketch, serious, type Problem } from "../src/lib/diagram/lint";
import { placeLabels, sketchBox, textLayout } from "../src/lib/diagram/sketch";
import type { DiagramItem, SketchShape } from "../src/types";
import { fixCompare } from "../src/lib/diagram/compare";

type Case = { name: string; lines: string[]; expect?: Problem["code"] };

// Sketches as the model wrote them in real lessons (coordinates and all)
const SKETCHES: Case[] = [
  { name: "Chip with three small parts (Five Generations, part 3)", lines: ["rect 80 40 160 100 Chip", "rect 100 60 30 30 Transistor", "rect 150 60 30 30 Resistor", "rect 200 60 30 30 Diode", "line 130 75 150 75", "line 180 75 200 75", "text 160 160 Multiple components on one silicon wafer"] },
  { name: "Vacuum tube (Five Generations, part 1)", lines: ["rect 110 50 100 80 Glass Tube", "arrow 60 90 106 90 current", "arrow 214 90 260 90 output"] },
  { name: "Packets with gaps and repeated labels (From Server to Screen) — must be caught", expect: "broken-path", lines: ["rect 20 70 50 40 Server", "rect 250 70 50 40 Browser", "arrow 75 80 120 50 Packet 1", "arrow 75 90 120 110 Packet 2", "arrow 180 50 245 80 Packet 1", "arrow 180 110 245 90 Packet 2", "text 160 160 Different paths speed up delivery of data"] },
  { name: "Packets through routers", lines: ["rect 10 70 60 40 Server", "circle 160 45 18 R1", "circle 160 135 18 R2", "rect 250 70 60 40 Browser", "arrow 70 82 142 50 packet A", "arrow 70 98 142 130 packet B", "arrow 178 50 250 82", "arrow 178 130 250 98"] },
  { name: "Packet header with addresses inside boxes", lines: ["rect 60 40 200 100 Packet", "rect 80 60 70 60 Source IP", "rect 170 60 70 60 Dest IP", "text 115 95 192.0.2.1", "text 205 95 203.0.113.5"] },
  { name: "Large file split into packets", lines: ["rect 20 70 80 40 Large File", "arrow 100 90 180 90 split", "rect 200 40 40 25 Pack 1", "rect 200 75 40 25 Pack 2", "rect 200 110 40 25 Pack 3", "text 160 160 Each packet carries a tiny part of the file"] },
  { name: "Architecture drawn off the canvas", lines: ["rect 30 50 80 80 Input Punch Card", "rect 140 30 140 120 Vacuum Tubes & Magnetic Drum", "rect 310 50 80 80 Output Printer", "arrow 110 90 140 90 data", "arrow 280 90 310 90 result"] },
  { name: "HTTP request", lines: ["rect 20 70 80 40 Browser", "rect 220 70 80 40 Server", "arrow 105 90 215 90 HTTP GET"] },
  { name: "Ball at rest (Newton's laws): support arrow drawn through the ball — must be caught", expect: "line-over-words", lines: ["rect 100 130 120 20 ground", "circle 160 110 20 ball", "arrow 160 50 160 86 gravity", "arrow 160 134 160 98 support", "text 160 20 net force is zero"] },
  { name: "Seesaw (prompt example)", lines: ["line 40 110 280 110", "circle 160 124 12", "rect 50 80 30 30 4 kg", "rect 240 80 30 30 4 kg", "arrow 65 40 65 76 weight", "text 160 165 4 × 1 m = 4 × 1 m"] },
];

// Boxes: names and links only; the layout must come out clean at every width
const BOXES: Case[] = [
  { name: "Packets take different routes", lines: ["Server: holds the website", "Router 1", "Router 2", "Browser", "Server -> Router 1: packet A", "Server -> Router 2: packet B", "Router 1 -> Browser", "Router 2 -> Browser"] },
  { name: "Integrated circuit", lines: ["Silicon chip { Transistor, Resistor, Capacitor }", "Transistor -- Resistor", "Resistor -- Capacitor"] },
  { name: "Chip fed from outside", lines: ["Silicon chip { Transistor, Resistor, Diode }", "Power supply -> Silicon chip: current", "Silicon chip -> Output pins: signals"] },
  { name: "First-generation architecture", lines: ["Input: punch cards", "CPU: vacuum tubes", "Memory: magnetic drum", "Output: printer", "Input -> CPU: data", "CPU <-> Memory", "CPU -> Output: result"] },
  { name: "Loading a web page (arrows both ways)", lines: ["Browser", "DNS server", "Web server", "Browser -> DNS server: site name", "DNS server -> Browser: IP address", "Browser -> Web server: HTTP GET", "Web server -> Browser: HTML page"] },
  { name: "Digestive system (long chain)", lines: ["Mouth -> Oesophagus -> Stomach -> Small intestine -> Large intestine", "Liver -> Small intestine: bile", "Pancreas -> Small intestine: enzymes"] },
  { name: "Food web", lines: ["Grass -> Rabbit", "Grass -> Grasshopper", "Rabbit -> Fox", "Grasshopper -> Frog", "Frog -> Snake", "Rabbit -> Snake", "Snake -> Hawk", "Fox -> Hawk"] },
  { name: "Boxes two levels deep", lines: ["Computer { CPU, Memory }", "CPU { ALU, Control unit }", "Control unit -> ALU: commands", "Memory -> CPU: instructions"] },
  { name: "Parts with no links", lines: ["Cell { Nucleus, Mitochondria, Ribosome, Cell membrane, Cytoplasm }"] },
  { name: "Long names and labels", lines: ["A very long box name that goes on and on -> Another fairly long box name: carries some useful data", "Another fairly long box name -> Short"] },
  { name: "Water cycle (a loop)", lines: ["Ocean -> Clouds: evaporation", "Clouds -> Mountains: precipitation", "Mountains -> River: runoff", "River -> Ocean: flow"] },
  { name: "Downward flow", lines: ["direction down", "Request -> Load balancer -> App server -> Database", "App server -> Cache: lookup"] },
];
const WIDTHS = [300, 360, 520, 680, 760];

let failed = 0;
const gallery: string[] = [];
const say = (ok: boolean, name: string, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `\n       ${detail}` : ""}`);
};

for (const c of SKETCHES) {
  const shapes = toShapes(c.lines);
  const found = serious(lintSketch(shapes));
  if (c.expect) say(found.some((p) => p.code === c.expect), c.name, found.length ? "" : `expected the check to report ${c.expect}`);
  else say(!found.length, c.name, found.map((p) => p.say).join("; "));
  gallery.push(`<figure><figcaption>${esc(c.name)}${found.length ? ` <b>${found.length} fault(s)</b>` : ""}</figcaption>${sketchSvg(shapes)}</figure>`);
}

for (const c of BOXES) {
  const spec = parseBoxes(c.lines);
  if (!spec) {
    say(false, c.name, "the lines didn't read as a diagram");
    continue;
  }
  const bad: string[] = [];
  for (const w of WIDTHS) {
    const l = layoutBoxes(spec, w);
    const found = serious(lintBoxes(l));
    if (found.length) bad.push(`at ${w}px: ${found.map((p) => p.say).join("; ")}`);
    if (w === 360 || w === 680) gallery.push(`<figure><figcaption>${esc(c.name)} · ${w}px${found.length ? ` <b>${found.length} fault(s)</b>` : ""}</figcaption>${boxesSvg(l, w)}</figure>`);
  }
  say(!bad.length, `boxes: ${c.name}`, bad.join("\n       "));
}

// Comparisons: the two names must be known ("Storage Choice" drew as "B" and "SSD (undefined)")
const cmp = (center: string | undefined, title: string, items: DiagramItem[]) => fixCompare({ type: "compare", title, center, items });
{
  const ssd = cmp("Storage Choice", "Storage Choice", [
    { label: "HDD", detail: "Best for cheap mass storage", side: "a" },
    { label: "SSD", detail: "Best for fast loading times", side: "b" },
  ]);
  say(ssd?.center === "HDD|SSD" && ssd.items[0].label === "Best for cheap mass storage", "compare: names written as item labels (Storage Choice)");
  say(cmp(undefined, "SSD vs HDD", [{ label: "Fast", side: "a" }, { label: "Cheap", side: "b" }])?.center === "SSD|HDD", "compare: names from an \"A vs B\" title");
  say(cmp("Pros and cons", "Pros and cons", [{ label: "Fast", side: "a" }, { label: "Cheap", side: "b" }]) === null, "compare: no names at all is not drawn");
}

const at = process.argv.indexOf("--gallery");
if (at > 0 && process.argv[at + 1]) {
  writeFileSync(process.argv[at + 1], `<!doctype html><meta charset="utf-8"><title>Diagram gallery</title><style>body{font-family:Lexend,system-ui,sans-serif;background:#f4f3ef;color:#3a3631;margin:24px}figure{display:inline-block;vertical-align:top;margin:0 16px 24px 0;background:#fff;border:1px solid #ddd;padding:12px;border-radius:8px}figcaption{font-size:13px;margin-bottom:8px}b{color:#b3261e}svg{display:block}</style><link href="https://fonts.googleapis.com/css2?family=Lexend:wght@400;500&display=swap" rel="stylesheet">${gallery.join("")}`);
  console.log(`gallery: ${process.argv[at + 1]}`);
}
console.log(failed ? `\n${failed} diagram test(s) failed` : "\nall diagram tests passed");
process.exit(failed ? 1 : 0);

// ---------- plain SVG for the gallery (same geometry the app draws) ----------

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function sketchSvg(shapes: SketchShape[]) {
  const [top, h] = sketchBox(shapes);
  const labels = placeLabels(shapes);
  const parts: string[] = [];
  shapes.forEach((s, i) => {
    const l = labels.get(i);
    const label = l && s.text ? `<text x="${l.x}" y="${l.y}" text-anchor="${l.anchor}" font-size="${l.size}">${l.lines ? l.lines.map((t, k) => `<tspan x="${l.x}" dy="${k ? l.size * 1.2 : 0}">${esc(t)}</tspan>`).join("") : esc(s.text)}</text>` : "";
    if (s.kind === "rect") parts.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/>${label}`);
    if (s.kind === "circle") parts.push(`<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="none" stroke="currentColor" stroke-width="1.6"/>${label}`);
    if (s.kind === "line" || s.kind === "arrow") parts.push(`<line x1="${s.x}" y1="${s.y}" x2="${s.x2}" y2="${s.y2}" stroke="currentColor" stroke-width="1.6" ${s.kind === "arrow" ? 'marker-end="url(#h)"' : ""}/>${l?.leader ? `<line x1="${l.leader[0]}" y1="${l.leader[1]}" x2="${l.leader[2]}" y2="${l.leader[3]}" stroke="currentColor" stroke-dasharray="2 3"/>` : ""}${label}`);
    if (s.kind === "text") {
      const t = textLayout(s, shapes);
      parts.push(`<text x="${t.x}" y="${t.top}" text-anchor="middle" font-size="${t.size}">${t.lines.map((x, k) => `<tspan x="${t.x}" dy="${k ? t.lh : 0}">${esc(x)}</tspan>`).join("")}</text>`);
    }
  });
  return `<svg width="480" viewBox="0 ${top} 320 ${h}" fill="currentColor">${head()}${parts.join("")}</svg>`;
}
function boxesSvg(l: BoxesLayout, w: number) {
  const parts: string[] = [];
  for (const n of l.nodes) {
    parts.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.holder ? 8 : 5}" fill="${n.holder ? "#f7f6f2" : "#fff"}" stroke="currentColor" stroke-width="${n.holder ? 1.2 : 1.6}"/>`);
    const cx = n.x + n.w / 2;
    if (n.holder) parts.push(`<text x="${n.x + 10}" y="${n.y + 16}" font-size="${FS}" font-weight="500">${esc(n.lines.join(" "))}</text>`);
    else {
      const total = n.lines.length * 16 + (n.note.length ? 4 + n.note.length * 14 : 0);
      let y = n.y + (n.h - total) / 2 + 12;
      for (const t of n.lines) {
        parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-size="${FS}" font-weight="500">${esc(t)}</text>`);
        y += 16;
      }
      y += 3;
      for (const t of n.note) {
        parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-size="${FSN}" opacity=".75">${esc(t)}</text>`);
        y += 14;
      }
    }
  }
  for (const e of l.edges) {
    parts.push(`<polyline points="${e.points.map((p) => p.join(",")).join(" ")}" fill="none" stroke="currentColor" stroke-width="1.4" ${e.kind !== "line" ? 'marker-end="url(#h)"' : ""} ${e.kind === "both" ? 'marker-start="url(#h)"' : ""}/>`);
    if (e.label) parts.push(`<text x="${e.label.x}" y="${e.label.y - (e.label.lines.length - 1) * 7 + 4}" text-anchor="middle" font-size="${FSE}" stroke="#fff" stroke-width="4" paint-order="stroke">${e.label.lines.map((t, k) => `<tspan x="${e.label!.x}" dy="${k ? 14 : 0}">${esc(t)}</tspan>`).join("")}</text>`);
  }
  return `<svg width="${Math.min(l.w, w)}" viewBox="0 0 ${l.w} ${l.h}" fill="currentColor" style="max-width:${w}px;outline:1px dashed #ccc">${head()}${parts.join("")}</svg>`;
}
function head() {
  return `<defs><marker id="h" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1.5 L9 5 L1 8.5" fill="none" stroke="currentColor" stroke-width="1.6"/></marker></defs>`;
}
