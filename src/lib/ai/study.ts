import type { Generator } from "@/hooks/use-study-request";
import type { QuizQuestion, SummaryData, Where } from "@/types";
import { CLOUD_MAX_CHARS, deviceMaxChars, generateJson, type JsonSchema, type Preference } from "@/lib/ai/hybrid";

/**
 * Study content from Firebase AI Logic: a lesson, a summary, a quiz or a flashcard deck.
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
const terms = (max: number) => ({
  type: "array",
  maxItems: max,
  items: { type: "object", properties: { term: str, meaning: str }, required: ["term", "meaning"] },
});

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

function toTerms(v: unknown): [string, string][] {
  return arr(v)
    .map((t): [string, string] => (isObj(t) ? [clean(t.term), clean(t.meaning)] : ["", ""]))
    .filter(([a, b]) => a && b);
}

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

// ---------- Summary ----------

const SUMMARY_SCHEMA: JsonSchema = {
  id: "summary-v2",
  schema: {
    type: "object",
    properties: {
      title: str,
      topic: str,
      tldr: str,
      points: {
        type: "array",
        minItems: 3,
        maxItems: 14,
        items: { type: "object", properties: { level: { type: "integer", minimum: 1, maximum: 3 }, text: str }, required: ["level", "text"] },
      },
      terms: terms(8),
      quiz: { type: "array", maxItems: 3, items: question },
    },
    required: ["title", "topic", "tldr", "points", "terms", "quiz"],
  },
};

function generateSummary(input: string, o: Options, prefer: Preference) {
  const prompt = `Summarize this material for a student. ${language(o)}
- title: a short title for the material
- topic: what it's about, in 2–5 lowercase words (e.g. "the french revolution")
- tldr: the whole thing in one sentence
- points: 8–12 key points in reading order, each one sentence. Mark **key words** in bold. level 1 = must know (about a third), 2 = important detail, 3 = extra detail
- terms: up to 6 key terms with one-line meanings
- quiz: 3 multiple-choice questions to check understanding. For each: why = one sentence explaining the right answer, correct = the right answer, wrong = 3 plausible wrong answers in the same style and length. Exactly one answer is right: every wrong answer is clearly false (never another true fact, use, example or function of the same thing).
Only use what the material says.
${richRules("A point")}

Material:
${material(input, CLOUD_MAX_CHARS)}`;
  return run(forDevice(prompt, richRules("A point"), input), SUMMARY_SCHEMA, prefer, (raw): SummaryData => {
    if (!isObj(raw)) throw empty("summary");
    const points = arr(raw.points)
      .map((p): [number, string] => (isObj(p) ? [Math.min(3, Math.max(1, Math.round(Number(p.level)) || 2)), clean(p.text)] : [0, ""]))
      .filter(([l, t]) => l && t);
    if (!points.length) throw empty("summary");
    // Short shows level 1 only, so make sure there is at least one
    if (!points.some(([l]) => l === 1)) points[0][0] = 1;
    return {
      title: clean(raw.title) || "Your summary",
      topic: clean(raw.topic) || "this topic",
      tldr: clean(raw.tldr),
      points,
      terms: toTerms(raw.terms),
      quiz: arr(raw.quiz).map(toQuestion).filter((q): q is QuizQuestion => !!q),
    };
  });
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

export const summaryGenerator: Generator = (r, prefer) =>
  input(r) ? generateSummary(input(r), r.options || {}, prefer).then((g) => ({ patch: { summary: g.data }, where: g.where, fellBack: g.fellBack })) : null;

/** Questions handed over ready-made (e.g. from a lesson) aren't regenerated */
export const quizGenerator: Generator = (r, prefer) =>
  r.questions?.length || !input(r) ? null : generateQuiz(input(r), r.options || {}, prefer).then((g) => ({ patch: g.data, where: g.where, fellBack: g.fellBack }));

/** Cards handed over ready-made (e.g. from a quiz) aren't regenerated */
export const deckGenerator: Generator = (r, prefer) =>
  r.cards?.length || !input(r) ? null : generateDeck(input(r), r.options || {}, prefer).then((g) => ({ patch: g.data, where: g.where, fellBack: g.fellBack }));
