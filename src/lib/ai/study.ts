import type { Generator } from "@/hooks/use-study-request";
import type { GuideData, QuizQuestion, Where } from "@/types";
import { CLOUD_MAX_CHARS, deviceMaxChars, generateJson, type JsonSchema, type Preference } from "@/lib/ai/hybrid";

/**
 * Study content from Firebase AI Logic: a study guide, a quiz or a flashcard deck.
 * Each tool has a JSON schema (sent to Gemini Nano and to the cloud model) and a check that turns
 * the answer into the shapes the pages already render. Anything malformed is dropped, not shown.
 */

export type Options = Record<string, string>;

export interface Generated<T> {
  data: T;
  where: Where;
  fellBack: boolean;
  /** How long the answer that was used took (ms) */
  ms?: number;
  /** Why Gemini Nano was stopped before the cloud wrote it, when it was */
  stalled?: string;
}

// ---------- shared helpers ----------

const str = { type: "string" } as const;
const strings = (min: number, max: number) => ({ type: "array", items: str, minItems: min, maxItems: max });
/**
 * A multiple-choice question as the model writes it. It never picks an option by number: small models
 * (Gemini Nano) often point at the wrong one. It explains first, then writes the right answer and the
 * wrong ones as text, and choiceQuestion() shuffles them and works out the index in code.
 */
export const choiceSchema = (wrongMin: number, wrongMax: number) => ({
  type: "object",
  properties: { question: str, why: str, correct: str, wrong: strings(wrongMin, wrongMax) },
  required: ["question", "why", "correct", "wrong"],
});
const question = choiceSchema(3, 3);

/** The words a sentence can't end on: text that stops on one was cut off by the model */
const DANGLING = /\b(the|a|an|is|are|was|were|be|of|to|and|or|in|on|at|for|with|by|as|that|which|its|their|from|into|than|such)$/i;

/**
 * Gemini Nano sometimes closes a field mid-sentence ("A CPU is the"). Trim a cut-off ending back to the
 * last whole sentence; "" when nothing whole is left.
 */
export function wholeSentences(s: string): string {
  const t = s.trim();
  if (!t || !DANGLING.test(t.replace(/[\s,;:–—-]+$/, ""))) return t;
  const lastEnd = (x: string) => Math.max(x.lastIndexOf(". "), x.lastIndexOf("? "), x.lastIndexOf("! "));
  const end = lastEnd(t);
  if (end <= 0) return "";
  const kept = t.slice(0, end + 1);
  // The cut often follows a heading-like scrap ("Central Processing Unit (CPU)."): drop it too
  const prev = lastEnd(kept);
  return prev > 0 && kept.slice(prev + 2).split(/\s+/).length <= 4 ? kept.slice(0, prev + 1) : kept;
}

/** The model's question, right answer and wrong answers as a shuffled [question, options, answer index, why] */
export function choiceQuestion(v: unknown, maxOptions = 4): QuizQuestion | null {
  if (!isObj(v)) return null;
  const q = clean(v.question);
  const correct = clean(v.correct);
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const seen = new Set([key(correct)]);
  const wrong = arr(v.wrong)
    .map(clean)
    .filter((w) => w && !seen.has(key(w)) && seen.add(key(w)))
    .slice(0, maxOptions - 1);
  if (!q || !correct || !wrong.length) return null;
  // A small model sometimes writes the whole question into one field ("What is X? a) … b) … correct: c") and
  // leaves only letters as the answers: drop it rather than show a broken question
  const letter = /^\(?[a-dA-D][).]?$/;
  if (/\bcorrect\s*:/i.test(q) || /(^|\s)\(?[aA][).]\s.+\s\(?[bB][).]\s/.test(q) || [correct, ...wrong].every((x) => letter.test(x))) return null;
  const options = [correct, ...wrong];
  // Fisher–Yates: the right answer lands anywhere
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return [q, options, options.indexOf(correct), wholeSentences(clean(v.why))];
}

const SYSTEM =
  "You are Scholia, a patient study tutor. Write accurate, clear content for students. Use plain language, short sentences and concrete examples. Never invent facts; if the material is thin, stay general. Reply only with JSON that matches the schema.";

export const language = (o: Options) => (o.language && o.language !== "Auto" ? `Write everything in ${o.language}.` : "Write in the same language as the material.");

/** The student's topic or notes, trimmed so a long paste still fits Gemini Nano's context */
export const material = (text: string, max = 6000) => {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max)}\n[…the rest was cut for length]` : t;
};

export const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const toQuestion = (v: unknown) => choiceQuestion(v);

const F = "```";
/**
 * How to write maths, code, tables and drawings inside a text field. The app renders them (rich/rich-text.tsx).
 * `where` says which fields may hold a block; everything else gets inline formatting only.
 */
const richRules = (where: string) => `Formatting, only when it helps:
- maths in LaTeX between $ signs, e.g. $x^2 - 4$, $\\frac{1}{2}mv^2$; a long equation on its own line between $$ signs
- short code or commands in backticks
${where} may also hold ONE block after its sentence, on new lines:
- code (programming topics only, under 12 lines): ${F}python, then the code, then ${F}
- a table: ${F}table, then rows like "Planet | Moons", the first row the column names, then ${F}
- how things connect or happen in order (a process, a cycle, a system): ${F}mermaid, then Mermaid code like "flowchart LR", "A[\"Server\"] -->|\"request\"| B[\"Browser\"]", then ${F} (words in double quotes, no styling, at most 10 nodes)
- geometry, forces or a function's graph: ${F}jsxgraph, then JessieCode, one statement per line ending with ;, like "A = point(0, 0);", "arrow([0, 1], [0, 3]);", "text(0.3, 2.7, 'support');", "f = function(x) { return x^2 - 4; };", "functiongraph(f, -3, 3);", then ${F} (words beside lines, never on them)
- one chemical compound: ${F}molecule, then its SMILES string like "CCO", then ${F}
Use a block only when the topic really needs one: a jsxgraph for a function or geometry or forces, code for programming, mermaid for how things connect, a molecule for a compound, a table to compare. Most items need none.`;

/** Gemini Nano's version: inline formatting only. Its drawing and table code rarely renders, and short rules keep it fast. */
const DEVICE_RICH = "Formatting: maths in LaTeX between $ signs (e.g. $x^2 - 4$), code in backticks. Plain sentences otherwise.";

/**
 * The device prompt: the cloud prompt with its long formatting rules swapped for the short ones, and the material
 * cut to what Gemini Nano can take. The cloud reads the whole document (a long one is sent there to begin with).
 */
const forDevice = (prompt: string, rules: string, input: string): { device: string; cloud: string } => ({
  device: prompt.replace(rules, DEVICE_RICH).replace(material(input, CLOUD_MAX_CHARS), material(input, deviceMaxChars())),
  cloud: prompt,
});

const empty = (what: string) => new Error(`The AI's ${what} came back empty. Try again, or add more detail.`);

async function run<T>(prompt: { device: string; cloud: string }, schema: JsonSchema, prefer: Preference, check: (raw: unknown) => T): Promise<Generated<T>> {
  const res = await generateJson<unknown>(prompt, schema, { system: SYSTEM, prefer });
  return { data: check(res.data), where: res.where, fellBack: res.fellBack, ms: res.ms, stalled: res.stalled };
}

// ---------- Study guide ----------

/**
 * A one-page study guide, laid out like a good revision sheet: the core concept, one table of the main types or
 * stages, the key formulas with what each variable means, and exam takeaways.
 */
const GUIDE_SCHEMA: JsonSchema = {
  id: "guide-v2",
  schema: {
    type: "object",
    properties: {
      title: str,
      topic: str,
      concept: str,
      table: {
        type: "object",
        properties: { title: str, head: strings(2, 5), rows: { type: "array", minItems: 2, maxItems: 6, items: strings(2, 5) } },
        required: ["title", "head", "rows"],
      },
      formulas: { type: "array", maxItems: 4, items: { type: "object", properties: { name: str, latex: str }, required: ["name", "latex"] } },
      variables: { type: "array", maxItems: 6, items: { type: "object", properties: { symbol: str, meaning: str }, required: ["symbol", "meaning"] } },
      takeaways: { type: "array", minItems: 3, maxItems: 6, items: { type: "object", properties: { label: str, text: str }, required: ["label", "text"] } },
    },
    required: ["title", "topic", "concept", "table", "formulas", "variables", "takeaways"],
  },
};

const LEVELS: Record<string, string> = {
  Beginner: "Write for a beginner: everyday words, no assumed background.",
  Intermediate: "Write for a high-school student.",
  Advanced: "Write for a university student: precise terms are fine.",
};

/** Notes or a document (use only what it says) vs. a topic or question (write what's well established) */
export const isNotes = (input: string) => input.length > 400 || input.split(/\n/).filter((l) => l.trim()).length > 4;

/**
 * The cloud prompt. Gemini Nano gets a shorter one (deviceGuidePrompt): the same fields in fewer words,
 * since every rule it reads costs time on the device.
 */
function cloudGuidePrompt(input: string, o: Options) {
  const notes = isNotes(input);
  return `Write a one-page study guide ${notes ? "from these notes" : "on this topic"}: the key definitions and takeaways a student needs for an exam. ${language(o)} ${LEVELS[o.level] || ""}
${notes ? "Use only the facts in the notes. Never add a fact, term, number or formula that isn't in them, and never change one: an input stays an input, a cause stays a cause." : "Use only well-established textbook facts. Leave out anything you are not sure of."}
- title: "<Subject> Study Guide: <topic>" (e.g. "Physics Study Guide: Types of Friction")
- topic: the topic in 2–5 lowercase words
- concept: the core concept in 2–3 sentences: what it is, how it acts and why it matters. Mark **key words** in bold.
- table: the main types, stages or parts side by side. title: a heading for it (e.g. "The 4 Types of Friction"). head: 3–5 column names; the first names the rows (e.g. "Type", "State of object", "Key mechanism", "Relative strength", "Real-world examples"). rows: one per type, stage or part (all of them, up to 6), with exactly as many cells as head, a few words per cell, the name first with its symbol in $…$ if it has one
- formulas: ${notes ? "only formulas in the notes, copied exactly" : "the key formulas, if the topic has any"}. name: what it gives (e.g. "Maximum static friction"); latex: the formula in LaTeX without $ signs (e.g. "f_{s,\\max} = \\mu_s N", "6CO_2 + 6H_2O \\rightarrow C_6H_{12}O_6 + 6O_2"). An empty list when there are none
- variables: what each symbol in the formulas stands for, with its unit when it has one. symbol: LaTeX without $ signs; meaning: one line. An empty list when there are no formulas
- takeaways: 4–6 essential exam takeaways. label: 1–4 words (e.g. "Strength hierarchy", "Surface area myth"); text: one or two sentences: a ranking, why something happens, a common misconception, or how to increase or reduce something. Maths in $…$
Check every sentence against ${notes ? "the notes" : "what you know for certain"} before you write it.

${notes ? "Notes" : "Topic"}:
${material(input, CLOUD_MAX_CHARS)}`;
}

function deviceGuidePrompt(input: string, o: Options) {
  const notes = isNotes(input);
  return `Make a one-page study guide ${notes ? "from these notes" : "on this topic"}. ${language(o)}
${notes ? "Only use facts from the notes, unchanged." : "Only use facts you are sure of."}
- title: "<Subject> Study Guide: <topic>"
- topic: 2–5 words
- concept: 2–3 sentences
- table: title; head: 3 column names that describe the cells, like "Stage", "What happens", "Example" (never the names of the stages themselves); rows: one per type or stage, its name first, then a few words for each other column
- formulas: ${notes ? "only formulas written in the notes; most notes have none, then []" : "every formula the topic names or is known for (e.g. F = ma), else []"}; name, and latex like "a^2 + b^2 = c^2"
- variables: each symbol in the formulas and what it means. Else []
- takeaways: 4–6; label 1–4 words, text one sentence
Maths in $…$.

${notes ? "Notes" : "Topic"}:
${material(input, deviceMaxChars())}`;
}

/** LaTeX a small model writes loosely: "C_6H_12O_6" (only the 1 subscripted), "->", "$" around it */
export function fixTex(t: string): string {
  return t
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/([_^])(\d{2,})/g, "$1{$2}")
    .replace(/<->|<=>/g, "\\rightleftharpoons ")
    .replace(/-+>/g, "\\rightarrow ")
    .trim();
}

/** A takeaway's label: "**Surface area myth:**" -> "Surface area myth"; a bare number ("1:") isn't one */
const label = (s: string) => {
  const t = s.replace(/\*\*/g, "").replace(/[:.\s]+$/, "").trim();
  return /^[\d\s.)#-]*$/.test(t) ? "" : t;
};

/** The coefficient of friction is mu: a model now and then writes nu (`\nu`) for it, so swap it when the key says friction */
function frictionMu(formulas: [string, string][], variables: [string, string][]) {
  if (!variables.some(([sym, m]) => /\\nu/.test(sym) && /coefficient/i.test(m) && /friction/i.test(m))) return;
  const mu = (t: string) => t.replace(/\\nu(?![a-z])/g, "\\mu");
  formulas.forEach((f) => (f[1] = mu(f[1])));
  variables.forEach((v) => (v[0] = mu(v[0])));
}

/** Notes with a formula in them: an equals sign, an arrow or maths */
const hasFormula = (notes: string) => /=|->|→|\$|\\[a-z]+/i.test(notes);

/**
 * The model's guide, checked piece by piece: broken parts are dropped, never shown.
 * `input` is what it was written from: a guide from notes with no formula in them gets no formulas, since any
 * the model writes there are made up (Gemini Nano filled one with "f_k = ATP").
 */
export function toGuide(raw: unknown, input = ""): GuideData {
  if (!isObj(raw)) throw empty("study guide");
  const t = isObj(raw.table) ? raw.table : {};
  // A small model sometimes writes the column names into the table's title ("Step | Location | Process")
  const tableTitle = clean(t.title).includes("|") ? "" : clean(t.title);
  const head0 = arr(t.head).map(clean).filter(Boolean).slice(0, 5);
  const rows0 = arr(t.rows)
    .map((r) => arr(r).map(clean))
    // A row has a name and as many cells as the head: a short one is padded, a row of blanks is dropped
    .map((r) => (r.length < head0.length ? [...r, ...Array(head0.length - r.length).fill("")] : r.slice(0, head0.length)))
    .filter((r) => r[0] && r.slice(1).some(Boolean));
  // A column no row fills is dropped (a small model sometimes adds more column names than it writes cells for)
  const keep = head0.map((_, i) => i === 0 || rows0.some((r) => r[i]));
  const head = head0.filter((_, i) => keep[i]);
  const rows = rows0.map((r) => r.filter((_, i) => keep[i]));
  const seen = new Set<string>();
  const takeaways = arr(raw.takeaways)
    .map((x): [string, string] => (isObj(x) ? [label(clean(x.label)), wholeSentences(clean(x.text))] : ["", ""]))
    .filter(([, text]) => text && !seen.has(text.toLowerCase()) && !!seen.add(text.toLowerCase()));
  const formulas = (isNotes(input) && !hasFormula(input) ? [] : arr(raw.formulas))
    .map((f): [string, string] => (isObj(f) ? [label(clean(f.name)), fixTex(clean(f.latex))] : ["", ""]))
    .filter(([, tex]) => tex && /[=\\^_]|rightarrow/.test(tex));
  const variables = formulas.length
    ? arr(raw.variables)
        .map((v): [string, string] => (isObj(v) ? [fixTex(clean(v.symbol)), clean(v.meaning)] : ["", ""]))
        .filter(([sym, m]) => sym && m && sym.length <= 24)
    : [];
  frictionMu(formulas, variables);
  const guide: GuideData = {
    title: clean(raw.title) || "Your study guide",
    topic: clean(raw.topic) || "this topic",
    concept: wholeSentences(clean(raw.concept)),
    table: head.length >= 2 && rows.length >= 2 ? { title: tableTitle, head, rows: rows.slice(0, 6) } : null,
    formulas: formulas.slice(0, 4),
    variables: variables.slice(0, 6),
    takeaways: takeaways.slice(0, 6),
  };
  if (!guide.concept && !guide.takeaways.length && !guide.table) throw empty("study guide");
  return guide;
}

function generateGuide(input: string, o: Options, prefer: Preference) {
  return run({ device: deviceGuidePrompt(input, o), cloud: cloudGuidePrompt(input, o) }, GUIDE_SCHEMA, prefer, (raw) => toGuide(raw, input));
}

// ---------- Quiz ----------

interface GeneratedQuiz {
  title: string;
  topic: string;
  tags: string[];
  questions: QuizQuestion[];
}

const QUIZ_SCHEMA = (n: number): JsonSchema => ({
  id: `quiz-v2-${n}`,
  schema: {
    type: "object",
    properties: {
      title: str,
      topic: str,
      questions: {
        type: "array",
        minItems: 1,
        maxItems: n,
        items: { ...question, properties: { ...question.properties, subtopic: str }, required: [...question.required, "subtopic"] },
      },
    },
    required: ["title", "topic", "questions"],
  },
});

const DIFFICULTY: Record<string, string> = {
  Easy: "Easy: test recall of the main facts and definitions.",
  Medium: "Medium: mix recall with understanding.",
  Hard: "Hard: test reasoning and application, not just recall. Make the wrong options plausible.",
};

function generateQuiz(input: string, o: Options, prefer: Preference) {
  const n = Math.min(20, Math.max(3, parseInt(o.count, 10) || 10));
  const prompt = `Write a multiple-choice quiz with exactly ${n} questions on this material. ${language(o)}
Difficulty — ${DIFFICULTY[o.difficulty] || DIFFICULTY.Medium}
- title: "<Subject>: <topic>" (e.g. "Physics: Newton's laws")
- topic: the topic in 2–5 words
- each question: why = a one-to-two sentence explanation of the right answer, correct = the right answer, wrong = 3 plausible wrong answers in the same style and length as the right one, and a 2–4 word subtopic it tests (reuse subtopic names so results can be grouped)
No trick questions, no "all of the above". Exactly one answer is right: every wrong answer is clearly false (never another true fact, use, example or function of the same thing).
${richRules("A question")} Options and explanations: inline formatting only.

Material:
${material(input, CLOUD_MAX_CHARS)}`;
  return run(forDevice(prompt, richRules("A question"), input), QUIZ_SCHEMA(n), prefer, (raw): GeneratedQuiz => {
    if (!isObj(raw)) throw empty("quiz");
    const items = arr(raw.questions)
      .map((q) => ({ q: toQuestion(q), tag: isObj(q) ? clean(q.subtopic) : "" }))
      .filter((x): x is { q: QuizQuestion; tag: string } => !!x.q)
      .slice(0, n);
    if (!items.length) throw empty("quiz");
    return { title: clean(raw.title) || "Your quiz", topic: clean(raw.topic) || "this topic", tags: items.map((x) => x.tag || "General"), questions: items.map((x) => x.q) };
  });
}

// ---------- Flashcards ----------

interface GeneratedDeck {
  title: string;
  cards: [string, string][];
}

const DECK_SCHEMA = (n: number): JsonSchema => ({
  id: `deck-v1-${n}`,
  schema: {
    type: "object",
    properties: {
      title: str,
      cards: {
        type: "array",
        minItems: 1,
        maxItems: n,
        items: { type: "object", properties: { front: str, back: str }, required: ["front", "back"] },
      },
    },
    required: ["title", "cards"],
  },
});

const CARD_DIFFICULTY: Record<string, string> = {
  Easy: "Easy: core terms and simple definitions.",
  Medium: "Medium: terms, definitions and key facts.",
  Hard: "Hard: include cards that ask why or how, not only what.",
};

function generateDeck(input: string, o: Options, prefer: Preference) {
  const n = Math.min(30, Math.max(3, parseInt(o.count, 10) || 10));
  const prompt = `Make exactly ${n} flashcards from this material. ${language(o)}
Difficulty — ${CARD_DIFFICULTY[o.difficulty] || CARD_DIFFICULTY.Medium}
- title: a short deck title
- each card: front = a term or a short question (under 12 words); back = the answer in one or two short sentences
One idea per card, no duplicates. If the material is a vocabulary list, keep its words.
${richRules("The back of a card")} The front: inline formatting only.

Material:
${material(input, CLOUD_MAX_CHARS)}`;
  return run(forDevice(prompt, richRules("The back of a card"), input), DECK_SCHEMA(n), prefer, (raw): GeneratedDeck => {
    if (!isObj(raw)) throw empty("flashcards");
    const seen = new Set<string>();
    const cards = arr(raw.cards)
      .map((c): [string, string] => (isObj(c) ? [clean(c.front), clean(c.back)] : ["", ""]))
      .filter(([f, b]) => f && b && !seen.has(f.toLowerCase()) && !!seen.add(f.toLowerCase()))
      .slice(0, n);
    if (!cards.length) throw empty("flashcards");
    return { title: clean(raw.title) || "Your flashcards", cards };
  });
}

// ---------- generators for useStudyRequest ----------

const input = (r: { prompt?: string }) => (r.prompt || "").trim();

export const guideGenerator: Generator = (r, prefer) =>
  input(r) ? generateGuide(input(r), r.options || {}, prefer).then((g) => ({ patch: { guide: g.data }, where: g.where, fellBack: g.fellBack })) : null;

/** Questions handed over ready-made (e.g. from a lesson) aren't regenerated */
export const quizGenerator: Generator = (r, prefer) =>
  r.questions?.length || !input(r) ? null : generateQuiz(input(r), r.options || {}, prefer).then((g) => ({ patch: g.data, where: g.where, fellBack: g.fellBack }));

/** Cards handed over ready-made (e.g. from a quiz) aren't regenerated */
export const deckGenerator: Generator = (r, prefer) =>
  r.cards?.length || !input(r) ? null : generateDeck(input(r), r.options || {}, prefer).then((g) => ({ patch: g.data, where: g.where, fellBack: g.fellBack }));
