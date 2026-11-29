import type { CourseRoadmap, Diagram, DiagramItem, DiagramType, GraphSpec, LessonBlock, LessonCheck, LessonOutline, LessonPart, SavedCourse, SavedLesson, Where } from "@/types";
import { deviceLimitMs, deviceMaxChars, generateJson, type JsonSchema, type Preference } from "@/lib/ai/hybrid";
import { arr, choiceQuestion, choiceSchema, clean, isObj, language, material, wholeSentences, type Generated, type Options } from "@/lib/ai/study";
import { rcNumber } from "@/lib/remote-config";
import { compileExpression } from "@/lib/math-expr";
import { layoutBoxes, parseBoxes, boxesWords } from "@/lib/diagram/boxes";
import { toShapes } from "@/lib/diagram/shapes";
import { fixCompare } from "@/lib/diagram/compare";
import { isLibType, LIB_TYPES } from "@/lib/diagram/libs";
import { lintBoxes, lintSketch, serious, type Problem } from "@/lib/diagram/lint";

/**
 * Learn: a course written in small pieces through Firebase AI Logic hybrid inference, so Gemini Nano can write
 * it on the device (free, private, offline) and the cloud model takes over when it can't.
 *  1. the roadmap: title, a one-line hook and as many topics as the subject needs (Remote Config `course_max_topics`)
 *  2. a topic's outline, only when the learner gets to it: 2–4 parts (`lesson_max_parts`) and the key terms
 *  3. each part: typed blocks (text, example, tip, mistake, remember, formula, worked steps), at most one
 *     diagram and a quick check
 *  4. on request only: one part again, simpler ("Explain it another way") or one level deeper
 * Diagrams are described, never drawn, by the model: a small JSON shape the app draws as SVG (learn/diagram.tsx).
 * Everything the model returns is checked here; anything malformed is dropped, not shown.
 */

const SYSTEM =
  "You are Scholia, writing a study lesson for a student. You are not chatting: you write the lesson itself, like the best textbook author who is also a great teacher. " +
  "Be precise, concrete and warm, never chatty. No greetings, no “Great question”, no “In this part we will…”, no restating the request, no closing offers. " +
  "Use plain language, short sentences and real examples with names or numbers. Never invent facts; if unsure, stay general. " +
  "Definitions are the standard ones a textbook or glossary of the subject gives, never made up for the occasion: say what kind of thing it is, then what sets it apart from others of that kind, without reusing the term's own words. " +
  "Only real terms of the subject get a definition (photosynthesis, a transistor, inflation, a plateau); the lesson's topic, a school subject or a field of study (European geography, computer history) is introduced in plain sentences, never as a definition. " +
  "Before answering, read your blocks once as the student would: every term is explained where it first appears, nothing relies on a later part, and every definition would pass a teacher's check. Reply only with JSON that matches the schema.";

const LEVEL: Record<string, string> = {
  Beginner: "Level: beginner. Assume no background, use everyday words and define every term.",
  Intermediate: "Level: intermediate. Assume the basics and build on them.",
  Advanced: "Level: advanced. Assume a solid base; cover mechanisms, edge cases and precise terms.",
  "All Levels": "Level: mixed. Start simple, then build up to the precise version.",
};
const level = (o: Options) => LEVEL[o.level] || LEVEL["All Levels"];

/** Parts per topic (Remote Config `lesson_max_parts`, 2–6) */
const maxParts = () => Math.min(6, Math.max(2, Math.round(rcNumber("lesson_max_parts")) || 4));
/** Topics per course (Remote Config `course_max_topics`, 4–20) */
const maxTopics = () => Math.min(20, Math.max(4, Math.round(rcNumber("course_max_topics")) || 12));

// ---------- schemas ----------

const str = { type: "string" } as const;

const ROADMAP_SCHEMA = (n: number): JsonSchema => ({
  id: `course-roadmap-v1-${n}`,
  schema: {
    type: "object",
    properties: {
      title: str,
      topic: str,
      hook: str,
      topics: { type: "array", minItems: 1, maxItems: n, items: { type: "object", properties: { heading: str, goal: str }, required: ["heading", "goal"] } },
    },
    required: ["title", "topic", "hook", "topics"],
  },
});

const OUTLINE_SCHEMA = (min: number, n: number): JsonSchema => ({
  id: `lesson-outline-v2-${min}-${n}`,
  schema: {
    type: "object",
    properties: {
      title: str,
      topic: str,
      hook: str,
      parts: { type: "array", minItems: min, maxItems: n, items: { type: "object", properties: { heading: str, goal: str }, required: ["heading", "goal"] } },
      terms: { type: "array", maxItems: 6, items: { type: "object", properties: { term: str, meaning: str }, required: ["term", "meaning"] } },
    },
    required: ["title", "topic", "hook", "parts", "terms"],
  },
});

const DIAGRAM_TYPES: DiagramType[] = ["mermaid", "jsxgraph", "molecule", "boxes", "sketch", "graph", "flow", "cycle", "tree", "parts", "compare", "timeline", "bars", "line"];

const DIAGRAM_SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string", enum: [...LIB_TYPES] },
    title: str,
    shapes: { type: "array", items: str },
    caption: str,
  },
  required: ["type", "title", "shapes"],
};

const BLOCK_KINDS = ["text", "define", "list", "example", "tip", "mistake", "remember", "formula", "steps", "code", "table"] as const;

const PART_SCHEMA = (withCheck: boolean): JsonSchema => ({
  id: `lesson-part-v3${withCheck ? "" : "-nocheck"}`,
  schema: {
    type: "object",
    properties: {
      blocks: {
        type: "array",
        minItems: 1,
        maxItems: 6,
        items: {
          type: "object",
          properties: { kind: { type: "string", enum: BLOCK_KINDS }, text: str, note: str, steps: { type: "array", maxItems: 9, items: str } },
          required: ["kind", "text"],
        },
      },
      diagram: DIAGRAM_SCHEMA,
      ...(withCheck
        ? {
            check: choiceSchema(2, 3),
          }
        : {}),
    },
    required: withCheck ? ["blocks", "check"] : ["blocks"],
  },
});

/** Gemini Nano writes a part without a diagram (its diagram code rarely draws); the cloud adds one when online */
const DEVICE_PART_SCHEMA = (withCheck: boolean): JsonSchema => {
  const s = PART_SCHEMA(withCheck).schema as { properties: Record<string, unknown>; required: string[] };
  const { diagram: _diagram, ...properties } = s.properties;
  void _diagram;
  return { id: `lesson-part-device-v1${withCheck ? "" : "-nocheck"}`, schema: { ...s, properties } };
};

const PART_DIAGRAM_SCHEMA: JsonSchema = { id: "lesson-part-diagram-v1", schema: { type: "object", properties: { diagram: DIAGRAM_SCHEMA } } };

// ---------- prompt pieces ----------

/** Gemini Nano's lesson prompts: the same jobs in far fewer words, so it starts fast and follows them */
const DEVICE_SYSTEM =
  "You are Scholia, writing study lessons for students. Be accurate and clear: plain language, short sentences, real examples with names or numbers. Never invent facts. Write titles and headings in normal capitalisation. No exclamation marks, no greetings and no chit-chat (no “fascinating”, “amazing” or “let’s”): start with the subject itself. Reply only with JSON that matches the schema.";

const DEVICE_BLOCK_RULES = `blocks: 3–5, in teaching order. kind:
- text: 2–4 sentences on one idea. **Bold** a key term the first time it appears.
- define: text is a technical term alone; note is its standard definition in one sentence.
- list: text is a lead-in ending with a colon; steps are 2–6 short items.
- example: one concrete case with real names or numbers.
- remember: the one sentence worth keeping.
- formula: text is the formula in LaTeX without $; note says what each symbol means.
- steps: a worked example: text is the problem, steps are 2–6 short steps.
- code: only for programming: text is the code, note is the language.
Start with a text block saying what this idea is and where it fits in the subject. Write about the subject, never "this part" or "we will". Don't repeat earlier parts. Maths in LaTeX between $ signs.`;

const BLOCK_RULES = `blocks: 3–6, in teaching order. kind:
- text: 2–4 sentences explaining one idea. **Bold** a key term the first time it appears.
- define: a technical term of the subject with an established meaning, which the student needs. text is the term alone (e.g. "Transistor", "Plateau"); note is its standard definition in one sentence: the kind of thing it is, then what sets it apart (e.g. "A plateau is an area of high, mostly flat land that rises sharply above the land around it."). The note never repeats the term's words to explain it.
  Not a define block: the lesson's topic or title, a subject or field of study ("European geography", "Computer history"), a period or event, a phrase made of everyday words, or anything whose "definition" would be "the study of …" the topic. Introduce those in a text block. If you don't know the standard definition, explain the idea in a text block instead.
- list: things that are a list by nature: the members of something (types, methods, stages, parts, causes, effects, features), 2–7 of them. text is the lead-in sentence ending in a colon (e.g. "Electrolysis has two main industrial uses:"); steps are the items in order, each "**Name**: what sets it apart in a few words" (under 15 words). Never a list of whole sentences, never a list where explaining in prose is clearer, at most one per part; how each one works is explained in text after it.
- example: one concrete case with real names or numbers.
- tip: a memory trick or shortcut.
- mistake: a common mistake and how to avoid it.
- remember: the one sentence worth keeping.
- formula: text is the formula in LaTeX without $ (e.g. "F = ma", "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}"); note says what each symbol means.
- steps: a worked example. text is the problem; steps are 2–6 short steps, each saying what you do and the result.
- code: only when the topic is programming. text is the code with real line breaks, under 25 lines, runnable; note is the language (e.g. "python").
- table: when several things are compared on the same points. text is the table's title; steps are its rows, cells separated by " | ", the first row the column names; 2–5 columns, 2–8 rows, short cells.
In any text, write maths in LaTeX between $ signs (e.g. $x^2 + 1$, $\\frac{1}{2}$) and short code in backticks.
How to build the part:
1. Start with a text block that places this part in the subject itself: say what it is and where it sits in the topic (e.g. "The second generation of computers, from about 1956 to 1963, …", "The second step of photosynthesis, …", "A hard disk drive stores data on spinning magnetic disks…", "Igneous rocks, the first of the three main rock types, …"). An ordinal like "first" or "second" counts members of the subject in the order part 1 listed them; it is never the part's number (the introduction isn't a member, so the second part can be the first rock type). Talk about the subject, never about the lesson: no "this part", "this lesson", "in this section", "we will", "the final part". Never start mid-story as if the student already knows which part this is.
2. If the part is about a named law, rule, principle, theorem or equation (Newton's first law, Ohm's law, the Pythagorean theorem, the law of demand…), state it in a define block right after the opening text: text is its name (e.g. "Newton's first law"), note is the law itself, stated accurately in your own plain words, never copied from a textbook (e.g. "Anything at rest stays put, and anything moving keeps going at the same speed in a straight line, until an outside force pushes or pulls it."). Explain it only after it has been stated.
   Then a define block for each new key term (1–2) before the explanation uses it. A term an earlier part already taught (its heading names it, or it's defined there) is not defined again; just use it.
3. Then explain how it works and why it matters, not only what happened: causes, effects, how it differs from the part before.
4. Then an example (or steps), and a remember block if there's one sentence worth keeping.
A comparison only comes after each thing in it has been defined and explained (in this part or an earlier one); put a comparison on several points in a table.
Don't repeat earlier parts.`;

const DIAGRAM_RULES = `diagram: optional, at most one, only when a picture teaches better than words. Leave it out otherwise.
Pick the type by what the picture shows. shapes holds its code, one line per item:
- "mermaid": how things connect or happen in order: a process, a cycle, a system and its parts, data moving between machines, messages back and forth, states, a timeline, a mind map, a simple bar or pie chart.
- "jsxgraph": real geometry or numbers on axes: forces on an object, vectors, triangles and angles, circles, a lever, the graph of a function, a motion graph.
- "molecule": the structure of one chemical compound.
mermaid:
- The first line is the kind: "flowchart LR" (left to right) or "flowchart TD" (top down), "sequenceDiagram", "stateDiagram-v2", "timeline", "mindmap", "pie" or "xychart-beta".
- Give every node a short id and put its words in double quotes: A["Server"] --> B["Router 1"]. Shapes: A["box"], B(["rounded"]), C{"question?"}, D(("circle")).
- An arrow's words: A -->|"packet A"| B. A plain line: A --- B. Boxes inside a box: subgraph chip["Silicon chip"], its nodes, then end.
- No colours or styling (no style, classDef, class, click or %% lines). At most 12 nodes, words under 5 per label.
Example: {"type":"mermaid","title":"Packets take different routes","shapes":["flowchart LR","S[\"Server\"] -->|\"packet A\"| R1[\"Router 1\"]","S -->|\"packet B\"| R2[\"Router 2\"]","R1 --> B[\"Browser\"]","R2 --> B"]}
Example: {"type":"mermaid","title":"The water cycle","shapes":["flowchart LR","O[\"Ocean\"] -->|\"evaporation\"| C[\"Clouds\"]","C -->|\"rain\"| L[\"Land\"]","L -->|\"rivers\"| O"]}
jsxgraph (JessieCode, JSXGraph's own language):
- One statement per line, each ending with ;. No comments, no const/let/var, no {…} attribute objects.
- Elements: A = point(x, y); (a named, labelled point) · segment(A, B); · arrow([x1, y1], [x2, y2]); (head at the second point) · line(A, B); · circle([x, y], r); · polygon(A, B, C); · angle(A, B, C); · text(x, y, 'words'); · axis([0, 0], [1, 0]); and axis([0, 0], [0, 1]); for axes · f = function(x) { return x^2 - 4; }; then functiongraph(f, -3, 3);
- Use numbers between -10 and 10. The app fits the view and keeps one scale on both axes.
- Words never sit on a line, an arrow or other words: put each text 0.3 to 0.5 beside the tip of the arrow it names. A force arrow starts on the object's edge and points the way the force acts.
Example (a ball at rest): {"type":"jsxgraph","title":"Forces on a ball at rest","shapes":["circle([0, 0], 1);","text(-0.4, 0, 'ball');","arrow([0, -1], [0, -3]);","text(0.3, -2.7, 'gravity 5 N');","arrow([0, 1], [0, 3]);","text(0.3, 2.7, 'support 5 N');"],"caption":"The forces balance, so the net force is zero."}
Example (a right triangle): {"type":"jsxgraph","title":"A 3-4-5 right triangle","shapes":["A = point(0, 0);","B = point(4, 0);","C = point(4, 3);","polygon(A, B, C);","angle(A, B, C);","text(1.8, -0.5, '4 cm');","text(4.3, 1.5, '3 cm');","text(1.2, 2, '5 cm');"]}
Example (a graph): {"type":"jsxgraph","title":"y = x² − 4","shapes":["axis([0, 0], [1, 0]);","axis([0, 0], [0, 1]);","f = function(x) { return x^2 - 4; };","functiongraph(f, -3, 3);","P = point(-2, 0);","Q = point(2, 0);"]}
molecule: shapes is one line, the compound's SMILES string (water "O", ethanol "CCO", carbon dioxide "O=C=O", benzene "c1ccccc1"). The title names the compound and its formula.`;

const CHECK_RULES = `check: one multiple-choice question on this part's goal that tests understanding, not word recall. why = one sentence explaining the right answer, correct = the right answer, wrong = 2–3 plausible wrong answers in the same style and length. Exactly one answer is right: every wrong answer is clearly false (never another true fact, use, example or function of the same thing).`;

const planText = (o: LessonOutline) => o.parts.map((p, i) => `${i + 1}. ${p.heading}: ${p.goal}`).join("\n");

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
function notADefinition(term: string, meaning: string): boolean {
  const t = term.toLowerCase().replace(/^(the|a|an)\s+/, "").trim();
  const m = meaning.toLowerCase().replace(new RegExp(`^(the |an? )?${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+(is|are|means)\\s+`), "");
  if (t.includes(" ") && /^(the |a |an )?(study|field|branch|science|history|overview|subject|topic|area of study)\b/.test(m)) return true;
  return t.length > 3 && m.includes(t);
}

function toBlock(v: unknown): LessonBlock | null {
  if (!isObj(v)) return null;
  const kind = clean(v.kind);
  // Prose is trimmed back to its last whole sentence when the model cut it off ("A CPU is the")
  const prose = kind === "text" || kind === "example" || kind === "tip" || kind === "mistake" || kind === "remember";
  const text = prose ? wholeSentences(clean(v.text)) : clean(v.text);
  if (!text) return null;
  if (kind === "text") return { kind: "text", text };
  if (kind === "define") {
    const meaning = wholeSentences(clean(v.note));
    // A definition that was cut off says nothing reliable: leave it out
    if (clean(v.note) && !meaning) return null;
    const term = cap(text.replace(/[:.]+$/, ""), 60);
    // A term without its meaning is just a word; show the sentence as text instead
    if (!meaning) return { kind: "text", text };
    // Not a real definition ("European geography: the study of … Europe", or the term explained by itself):
    // keep the words as a plain sentence, without the Definition label
    if (notADefinition(term, meaning)) {
      // Already a whole sentence ("RAM is short for …"): show it as written, never "Term is rAM is …"
      if (/^[A-Z0-9].*\b(is|are|was|were|means|stands for)\b/.test(meaning)) return { kind: "text", text: meaning };
      return { kind: "text", text: `**${term}** ${/^(is|are|was|were|means)\b/i.test(meaning) ? "" : "is "}${meaning}` };
    }
    return { kind: "define", term, meaning };
  }
  if (kind === "example" || kind === "tip" || kind === "mistake" || kind === "remember") return { kind: "callout", tone: kind, text };
  if (kind === "formula") {
    const note = clean(v.note);
    return note ? { kind: "formula", text, note } : { kind: "formula", text };
  }
  if (kind === "code") {
    // Keep the code's own line breaks and indentation; drop blank lines at the ends
    const code = (typeof v.text === "string" ? v.text : "").replace(/^\s*\n|\n\s*$/g, "").replace(/\t/g, "  ");
    const lines = code.split("\n").slice(0, 40);
    if (!lines.some((l) => l.trim())) return null;
    const language = cap(clean(v.note).toLowerCase().replace(/[^a-z0-9+#.-]/g, ""), 20);
    return language ? { kind: "code", code: lines.join("\n"), language } : { kind: "code", code: lines.join("\n") };
  }
  if (kind === "table") return toTable(text, arr(v.steps).map(clean));
  if (kind === "list") {
    const items = arr(v.steps)
      .map(clean)
      .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))
      .filter(Boolean)
      .slice(0, 8);
    // One item isn't a list: keep the words as text
    return items.length >= 2 ? { kind: "list", text, items } : { kind: "text", text: items.length ? `${text} ${items[0]}` : text };
  }
  if (kind === "steps") {
    const steps = arr(v.steps).map(clean).filter(Boolean).slice(0, 6);
    // A worked example needs steps; without them it's still worth showing as text
    return steps.length >= 2 ? { kind: "steps", title: text, steps } : { kind: "callout", tone: "example", text };
  }
  return null;
}

function toCheck(v: unknown): LessonCheck | undefined {
  const q = choiceQuestion(v);
  return q ? { question: q[0], options: q[1], answer: q[2], why: q[3] } : undefined;
}

/** The model's part as blocks; the diagram goes after the first block that explains */
function toBlocks(raw: unknown): LessonBlock[] {
  if (!isObj(raw)) return [];
  const blocks = arr(raw.blocks)
    .map(toBlock)
    .filter((b): b is LessonBlock => !!b)
    .slice(0, 6);
  const diagram = toDiagram(raw.diagram);
  return diagram ? withDiagram(blocks, diagram) : blocks;
}

/** The blocks with the diagram placed after the opening text and its definitions, so terms come before the picture */
function withDiagram(blocks: LessonBlock[], diagram: Diagram): LessonBlock[] {
  // A comparison drawn next to a table of the same comparison says it twice; the table holds more
  const twice = diagram.type === "compare" && blocks.some((b) => b.kind === "table");
  if (!blocks.length || twice) return blocks;
  const out = [...blocks];
  let at = Math.max(1, out.findIndex((b) => b.kind === "text") + 1);
  while (out[at]?.kind === "define") at++;
  out.splice(Math.min(at, out.length), 0, { kind: "diagram", diagram });
  return out;
}

/**
 * What's wrong with a diagram as it will be drawn (empty when nothing is). Boxes are checked at a phone
 * width and a desktop width; structural types are drawn by fixed layouts and aren't checked here.
 */
function diagramProblems(d: Diagram): Problem[] {
  if (d.type === "sketch") return serious(lintSketch(d.shapes || []));
  if (d.type === "boxes" && d.boxes) return serious([...lintBoxes(layoutBoxes(d.boxes, 320)), ...lintBoxes(layoutBoxes(d.boxes, 680))]);
  return [];
}

/**
 * A part's diagram goes through the drawing check. If it fails, the model gets one go at redrawing it,
 * told exactly what was wrong; if that fails too, the part goes out without a diagram rather than with a
 * broken one. Costs nothing when the first drawing is fine.
 */
async function checkedDiagram(blocks: LessonBlock[], outline: LessonOutline, i: number, o: Options, prefer: Preference, signal?: AbortSignal): Promise<LessonBlock[]> {
  const at = blocks.findIndex((b) => b.kind === "diagram");
  if (at < 0) return blocks;
  const faultsOf = async (d: Diagram): Promise<string[]> => {
    if (isLibType(d.type)) return (await import("@/lib/diagram/libs")).diagramFaults(d);
    return diagramProblems(d).map((p) => p.say);
  };
  const d = (blocks[at] as Extract<LessonBlock, { kind: "diagram" }>).diagram;
  const faults = await faultsOf(d);
  if (!faults.length) return blocks;
  console.info(`[Scholia] part ${i + 1}: the ${d.type} diagram failed the drawing check, asking for a redraw: ${faults.join(" | ")}`);
  const prompt = `Redraw the diagram for part ${i + 1} ("${outline.parts[i]?.heading || ""}") of the lesson "${outline.title}". ${language(o)}
The drawing had these faults:
${faults.map((f) => `- ${f}`).join("\n")}
The diagram as it was (type ${d.type}):
${d.code || ""}
Fix the faults and return the whole diagram again.

${DIAGRAM_RULES}`;
  try {
    const res = await generateJson<unknown>(prompt, { id: "lesson-diagram-v2", schema: DIAGRAM_SCHEMA }, { system: SYSTEM, prefer, signal });
    const again = toDiagram(res.data);
    const still = again && isLibType(again.type) ? await faultsOf(again) : ["no diagram came back"];
    if (again && !still.length) return blocks.map((b, k) => (k === at ? { kind: "diagram", diagram: again } : b));
    console.info(`[Scholia] part ${i + 1}: the redraw failed too, so the part goes out without a diagram: ${still.join(" | ")}`);
  } catch {
    // A failed redraw just means no diagram
  }
  return blocks.filter((_, k) => k !== at);
}

/** A title or sentence without exclamation marks: "Photosynthesis: Plant Food!" → "Photosynthesis: Plant Food" */
const calm = (s: string) => s.replace(/!+(?=["'”’)]?\s*$)/, "").replace(/!+/g, ".").replace(/\.{2,}/g, ".").trim();

const empty = (what: string) => new Error(`The AI's ${what} came back empty. Try again, or add more detail.`);

// ---------- generators ----------

const HEADING_RULE = `A heading names what it is, so it makes sense read on its own. When the subject is a sequence (generations, stages, steps, periods, phases), start the heading with its place and add dates when known, e.g. "Generation 2: Transistors (1956–1963)", "Stage 1: Light reactions".`;

const COMPARE_ORDER = `- Anything that will be compared gets defined first, with how it works (e.g. "How a hard drive works", "How an SSD works").
- Only then the comparison on the same points (speed, cost, lifespan…), then when to choose which or how to use it.
Never open with a comparison, a list of differences, a detail or a single case.`;

/**
 * The course roadmap: as many topics as the subject needs, so nothing is squeezed to fit a lesson length.
 * A narrow question is one topic; a whole subject is many. Each topic's lesson is planned and written later,
 * only when the learner gets to it.
 */
export function generateCourseRoadmap(input: string, o: Options, prefer: Preference, signal?: AbortSignal): Promise<Generated<CourseRoadmap>> {
  const n = maxTopics();
  const prompt = `Plan a course for this request: a roadmap of topics the student learns one at a time, each taught later as its own short lesson. ${language(o)} ${level(o)}
- title: clear and specific, under 8 words
- topic: what it's about, in 2–5 lowercase words
- hook: one sentence on why this matters in real life, concrete, not a question
- topics: in teaching order, each with a heading (under 8 words) and a goal (one sentence starting with a verb: what the student will be able to do after it).
  ${HEADING_RULE}
How many topics: as many as the subject needs, from 1 to ${n}. One narrow idea, fact or question ("what is a transistor", "SSD vs HDD") is 1 or 2 topics. A whole subject, a course or exam syllabus, or notes covering several ideas gets one topic for each idea worth mastering on its own.
Cover everything: when the subject has more members than ${n} topics (planets, bones, elements, wars…), group neighbouring members into one topic (e.g. "The inner planets: Mercury to Mars") so every one is still taught. Never leave a member out to make it fit.
Order the topics the way a good textbook does, from the general idea to the details:
- Topic 1 introduces the subject as a whole: what it is in plain words, what it's for and where the student meets it. When the subject is made of members (types, groups, stages, generations, laws, parts of a system), its goal also names them all, in the order the later topics take them.
${COMPARE_ORDER}
If the request contains notes or material, cover that material, all of it; otherwise teach the subject.

Request:
${material(input, 12000)}`;
  // On the device: fewer topics (each is written by Nano later) and the rules that matter most
  // Gemini Nano plans a course only offline (online, the cloud plans every course): a few topics it can write itself
  const dn = Math.min(n, 6);
  const devicePrompt = `Plan a course for this request: topics the student learns one at a time. ${language(o)} ${level(o)}
- title: under 8 words
- topic: what it's about, in 2–5 lowercase words
- hook: one sentence on why it matters in real life
- topics: 1 to ${dn}, in teaching order, each with a heading (under 8 words) and a goal (one sentence starting with a verb). A narrow question ("what is a transistor") is 1 topic. A whole subject ("photosynthesis", "the French Revolution") or notes with several ideas gets 3 to ${dn} topics, one per main idea or stage. Topic 1 introduces the subject as a whole. For a sequence, start the heading with its place, e.g. "Stage 1: Light reactions".

Request:
${material(input, deviceMaxChars())}`;
  return generateJson<unknown>({ device: devicePrompt, cloud: prompt }, { device: ROADMAP_SCHEMA(dn), cloud: ROADMAP_SCHEMA(n) }, { system: { device: DEVICE_SYSTEM, cloud: SYSTEM }, prefer, signal, deviceLimitMs: deviceLimitMs(2 / 3) }).then((res) => {
    const raw = res.data;
    if (!isObj(raw)) throw empty("course plan");
    const topics = arr(raw.topics)
      .map((p) => (isObj(p) ? { heading: cap(clean(p.heading), 80), goal: clean(p.goal) } : { heading: "", goal: "" }))
      .filter((p) => p.heading)
      .slice(0, n);
    if (!topics.length) throw empty("course plan");
    return { data: { title: calm(clean(raw.title)) || "Your course", topic: clean(raw.topic) || "this topic", hook: calm(clean(raw.hook)), topics: topics.map((x) => ({ heading: calm(x.heading), goal: calm(x.goal) })) }, where: res.where, fellBack: res.fellBack, ms: res.ms, stalled: res.stalled };
  });
}

/** A lesson saved before Learn became a course, as a course of one topic */
export function lessonToCourse(l: SavedLesson): SavedCourse {
  return {
    roadmap: { title: l.outline.title, topic: l.outline.topic, hook: l.outline.hook, topics: [{ heading: l.outline.title, goal: l.outline.hook }] },
    roadmapWhere: l.outlineWhere,
    lessons: [l],
    current: 0,
  };
}

/** One topic of a course, planned as a short lesson of parts (or the whole lesson, for a course of one topic) */
export function generateLessonOutline(input: string, o: Options, prefer: Preference, signal: AbortSignal | undefined, course: CourseRoadmap, index: number): Promise<Generated<LessonOutline>> {
  const n = maxParts();
  const many = course.topics.length > 1;
  const min = many ? 2 : 3;
  const max = Math.max(min, many ? n : n + 1);
  const t = course.topics[index];
  const prev = course.topics[index - 1];
  const where = many
    ? `The course "${course.title}" is a roadmap of ${course.topics.length} topics, learned one at a time:
${course.topics.map((x, k) => `${k + 1}. ${x.heading}: ${x.goal}${k === index ? "   <- this lesson" : ""}`).join("\n")}
Plan the lesson for topic ${index + 1} only: ${t.heading}. Goal: ${t.goal}
Earlier topics are already learned: build on them and never teach them again. Later topics come after: don't teach them yet.
`
    : "";
  const opening = !many
    ? `Part 1 introduces the topic as a whole: what it is in plain words, what it's for and where the student meets it (for "SSD vs HDD": what computer storage is and why a computer needs it). Its heading names the idea, e.g. "What computer storage is".`
    : index === 0
      ? `Part 1 introduces the subject of the whole course: what it is in plain words, what it's for and where the student meets it. Its heading names the idea.`
      : `Part 1 opens this topic: how it follows from the topic before ("${prev?.heading || ""}") in one idea, then what this topic is in plain words. Its heading names this topic's idea, not the earlier one.`;
  const prompt = `Plan a short lesson. ${language(o)} ${level(o)}
${where}- title: ${many ? `"${t.heading}", exactly` : "clear and specific, under 8 words"}
- topic: what ${many ? "this topic" : "it"}'s about, in 2–5 lowercase words
- hook: one sentence on why this matters in real life, concrete, not a question
- parts: ${min}–${max} parts in teaching order, each with a heading (under 8 words) and a goal (one sentence starting with a verb: what the student will be able to do). Use only as many as the ${many ? "topic" : "lesson"} needs.
  ${HEADING_RULE}
- terms: up to 6 technical terms ${many ? "this topic" : "the lesson"} teaches, each with its standard one-line definition (never the topic itself or a field of study${many ? ", never a term an earlier topic taught" : ""})
Order the parts the way a good textbook chapter does, from the general idea to the details:
- ${opening}
  When ${many ? "this topic" : "the topic"} is made of members (types, groups, kinds, stages, generations, laws, parts of a system), part 1 also gives the whole map: how many there are and their names, in the order the later parts take them. Its goal says so, e.g. "Explain what a rock is and name the three main rock types: igneous, sedimentary and metamorphic."
${COMPARE_ORDER}
If the request contains notes or material, teach ${many ? "the part of it this topic covers" : "that material"}; otherwise teach the topic.

Request:
${material(input, 12000)}`;
  const before = course.topics.slice(0, index).map((x) => x.heading);
  const devicePrompt = `Plan a short lesson. ${language(o)} ${level(o)}
${many ? `It is topic ${index + 1} of ${course.topics.length} of the course "${course.title}": ${t.heading}. Goal: ${t.goal}\n${before.length ? `Already learned: ${before.join("; ")}. Don't teach those again.\n` : ""}` : ""}- title: ${many ? `"${t.heading}", exactly` : "clear and specific, under 8 words"}
- topic: what it's about, in 2–5 lowercase words
- hook: one sentence on why it matters in real life
- parts: ${min}–${max} parts in teaching order, each with a heading (under 8 words) and a goal (one sentence starting with a verb). Part 1 ${index === 0 || !many ? "introduces the subject: what it is, what it's for, where the student meets it" : `says how this topic follows from "${prev?.heading || ""}", then what it is`}. When the topic has members (types, stages, laws…), part 1 names them all and later parts take one each.
- terms: up to 4 technical terms it teaches, each with its standard one-line definition

Request:
${material(input, deviceMaxChars())}`;
  return generateJson<unknown>({ device: devicePrompt, cloud: prompt }, OUTLINE_SCHEMA(min, max), { system: { device: DEVICE_SYSTEM, cloud: SYSTEM }, prefer, signal, deviceLimitMs: deviceLimitMs(2 / 3) }).then((res) => {
    const raw = res.data;
    if (!isObj(raw)) throw empty("lesson plan");
    const parts = arr(raw.parts)
      .map((p) => (isObj(p) ? { heading: cap(clean(p.heading), 80), goal: clean(p.goal) } : { heading: "", goal: "" }))
      .filter((p) => p.heading)
      .slice(0, max);
    if (parts.length < (many ? 1 : 2)) throw empty("lesson plan");
    const terms = arr(raw.terms)
      .map((x): [string, string] => (isObj(x) ? [clean(x.term), clean(x.meaning)] : ["", ""]))
      .filter(([a, b]) => a && b);
    // A course topic keeps its roadmap name (the learner saw it on the roadmap); only a lone lesson takes the model's title
    const outline: LessonOutline = { title: (many && t?.heading) || calm(clean(raw.title)) || t?.heading || "Your lesson", topic: clean(raw.topic) || "this topic", hook: calm(clean(raw.hook)), parts: parts.map((x) => ({ heading: calm(x.heading), goal: calm(x.goal) })), terms };
    if (many) outline.course = { title: course.title, index, topics: course.topics.map((x) => x.heading) };
    return { data: outline, where: res.where, fellBack: res.fellBack, ms: res.ms, stalled: res.stalled };
  });
}

/** Where a topic's lesson sits in its course, for the prompts that write its parts */
function courseLine(outline: LessonOutline): string {
  const c = outline.course;
  if (!c || c.topics.length < 2) return "";
  const before = c.topics.slice(0, c.index);
  const after = c.topics.slice(c.index + 1);
  return `This lesson is topic ${c.index + 1} of ${c.topics.length} of the course "${c.title}".${before.length ? ` Already learned in earlier topics (use what they taught, don't teach it again): ${before.join("; ")}.` : ""}${after.length ? ` Coming in later topics (don't teach them yet): ${after.join("; ")}.` : ""}\n`;
}

export async function generateLessonPart(input: string, outline: LessonOutline, i: number, o: Options, prefer: Preference, signal?: AbortSignal): Promise<LessonPart> {
  const p = outline.parts[i];
  const c = outline.course;
  const meeting = c && c.index > 0 ? `building on the topic before it ("${c.topics[c.index - 1]}"): one sentence on how it follows from that, then` : "to someone meeting it for the first time:";
  const prompt = `Write part ${i + 1} of ${outline.parts.length} of the lesson "${outline.title}". ${language(o)} ${level(o)}
${courseLine(outline)}The plan:
${planText(outline)}

Write only part ${i + 1}: ${p.heading}. Goal: ${p.goal}
${i === 0 ? `This is the opening part. Begin with a text block that introduces "${outline.topic}" ${meeting} what it is, what it's for, where they meet it in real life, written about the subject (not "this lesson will…"). If the topic is itself a technical term with a standard definition (e.g. "photosynthesis", "a transistor", "inflation"), follow with a define block for it; if it is a field, region, period or broad subject (e.g. "European geography", "World War II", "computer history"), don't define it: the opening text already introduces it. Then, when the later parts each take one member of the topic (a type, group, stage, generation, law…), a list block that gives the map: text says how many there are (e.g. "Rocks come in three main types:"), steps name each one in the order the later parts take them, with a few words on what sets it apart (e.g. "**Igneous**: formed from cooling magma", "**Sedimentary**: formed from layers of settled grains", "**Metamorphic**: rocks changed by heat and pressure"). The later parts are:
${outline.parts.slice(1).map((q, k) => `${k + 2}. ${q.heading}: ${q.goal}`).join("\n")}
Don't explain any of them in detail yet, and don't compare them.
` : ""}
${BLOCK_RULES}

${DIAGRAM_RULES}

${CHECK_RULES}

The student's request (teach from it if it has notes):
${material(input, 8000)}`;
  const devicePrompt = `Write part ${i + 1} of ${outline.parts.length} of the lesson "${outline.title}": ${p.heading}. Goal: ${p.goal}
${language(o)} ${level(o)}
The lesson's parts:
${planText(outline)}
${i > 0 ? `Earlier parts already introduced ${outline.course?.title || outline.title}: don't define it or say what it is again. Start with this part's own idea.\n` : ""}${i === 0 ? `This is the opening part. Its first sentence says what ${outline.course?.title || outline.title} is, in plain words; then what it's for and where the student meets it in real life. Don't open with a wider field (not "Biology is…" for photosynthesis).\n` : ""}
${DEVICE_BLOCK_RULES}

${CHECK_RULES}

The student's request:
${material(input, Math.min(3000, deviceMaxChars()))}`;
  const res = await generateJson<unknown>({ device: devicePrompt, cloud: prompt }, { device: DEVICE_PART_SCHEMA(true), cloud: PART_SCHEMA(true) }, { system: { device: DEVICE_SYSTEM, cloud: SYSTEM }, prefer, signal });
  const blocks = await finishBlocks(toBlocks(res.data), res.where, outline, i, o, prefer, signal);
  if (!blocks.length) throw empty("lesson part");
  return { heading: p.heading, blocks, check: isObj(res.data) ? toCheck(res.data.check) : undefined, where: res.where, ...(res.stalled ? { stalled: res.stalled } : {}) };
}

/**
 * A written part's diagram. The cloud's own goes through the drawing check. A part Gemini Nano wrote has none
 * (its diagram code rarely draws), so when the cloud can be reached, it draws one for the part; offline, and
 * with "On-device only", the part goes out without.
 */
async function finishBlocks(blocks: LessonBlock[], where: Where, outline: LessonOutline, i: number, o: Options, prefer: Preference, signal?: AbortSignal): Promise<LessonBlock[]> {
  if (where === "cloud") return checkedDiagram(blocks, outline, i, o, prefer === "device-only" ? prefer : "cloud", signal);
  if (prefer === "device-only" || !blocks.length || (typeof navigator !== "undefined" && !navigator.onLine)) return blocks;
  const p = outline.parts[i];
  const prompt = `Lesson "${outline.title}", part ${i + 1}: ${p?.heading || ""}. ${language(o)}
The part:
${material(partText({ heading: p?.heading || "", blocks, where }), 2500)}

Add one diagram to go with this part, only when a picture teaches it better than words; otherwise leave diagram out.

${DIAGRAM_RULES}`;
  try {
    const res = await generateJson<unknown>(prompt, PART_DIAGRAM_SCHEMA, { system: SYSTEM, prefer: "cloud", signal });
    const diagram = isObj(res.data) ? toDiagram(res.data.diagram) : null;
    if (!diagram) return blocks;
    return checkedDiagram(withDiagram(blocks, diagram), outline, i, o, "cloud", signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    // No diagram is fine: the part is complete without one
    return blocks;
  }
}

/** A part's text, for rewriting it or for the study chat */
export function partText(part: LessonPart): string {
  return part.blocks
    .map((b) => {
      if (b.kind === "steps") return `${b.title}\n${b.steps.map((s, n) => `Step ${n + 1}: ${s}`).join("\n")}`;
      if (b.kind === "list") return `${b.text}\n${b.items.map((s) => `- ${s}`).join("\n")}`;
      if (b.kind === "diagram" && b.diagram.code) return `[Diagram: ${b.diagram.title}${b.diagram.caption ? `: ${b.diagram.caption}` : ""}]`;
      if (b.kind === "diagram") return `[Diagram: ${b.diagram.title}: ${[...b.diagram.items.map((x) => x.label), ...(b.diagram.shapes || []).map((s) => s.text || ""), ...(b.diagram.boxes ? boxesWords(b.diagram.boxes) : [])].filter(Boolean).join(", ")}]`;
      if (b.kind === "code") return `Code${b.language ? ` (${b.language})` : ""}:\n${b.code}`;
      if (b.kind === "table") return `${b.title}\n${[b.head, ...b.rows].map((r) => r.join(" | ")).join("\n")}`;
      if (b.kind === "formula") return `${b.text}${b.note ? ` (${b.note})` : ""}`;
      if (b.kind === "define") return `${b.term}: ${b.meaning}`;
      return b.text;
    })
    .join("\n");
}

/**
 * "Explain it another way" (simpler: replaces the part) or "Go deeper" (more blocks added under it).
 * Only runs when the student asks, so it costs nothing otherwise.
 */
export async function rewriteLessonPart(outline: LessonOutline, i: number, part: LessonPart, how: "simpler" | "deeper", o: Options, prefer: Preference): Promise<{ blocks: LessonBlock[]; check?: LessonCheck; where: Where }> {
  const ask =
    how === "simpler"
      ? `Rewrite this part for a student who didn't get it the first time. The first block must be an example block with an everyday analogy (something from home, sport or the kitchen) that maps onto the idea. Then explain it again in plainer, shorter sentences than before, from a different angle than the current version. Keep it accurate and keep the same goal.`
      : `Write a follow-up that goes one level deeper than this part: why it works (the mechanism), an edge case or exception, and a harder worked example (a steps block). Don't repeat what the part already says. 2–4 blocks.`;
  const prompt = `Lesson "${outline.title}", part ${i + 1}: ${part.heading}. ${language(o)} ${level(o)}
${courseLine(outline)}The part as it is now:
${material(partText(part), 3000)}

${ask}

${BLOCK_RULES}

${DIAGRAM_RULES}
${how === "simpler" ? `\n${CHECK_RULES}` : ""}`;
  const devicePrompt = `Lesson "${outline.title}", part ${i + 1}: ${part.heading}. ${language(o)} ${level(o)}
The part as it is now:
${material(partText(part), 2000)}

${ask}

${DEVICE_BLOCK_RULES}
${how === "simpler" ? `\n${CHECK_RULES}` : ""}`;
  const res = await generateJson<unknown>({ device: devicePrompt, cloud: prompt }, { device: DEVICE_PART_SCHEMA(how === "simpler"), cloud: PART_SCHEMA(how === "simpler") }, { system: { device: DEVICE_SYSTEM, cloud: SYSTEM }, prefer });
  const blocks = await finishBlocks(toBlocks(res.data), res.where, outline, i, o, prefer);
  if (!blocks.length) throw empty(how === "simpler" ? "new explanation" : "deeper explanation");
  return { blocks, check: how === "simpler" && isObj(res.data) ? toCheck(res.data.check) : undefined, where: res.where };
}
