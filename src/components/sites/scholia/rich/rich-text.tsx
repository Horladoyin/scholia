"use client";

import { useMemo, useState, type ReactNode } from "react";
import katex from "katex";
import { toDiagram, toTable } from "@/lib/ai/lesson";
import { DiagramFigure } from "@/components/sites/scholia/learn/diagram";
import { restoreTexControls } from "@/lib/tex-escape";

/*
 * The one renderer for text the AI writes, on every page:
 *   inline   **bold**, `code`, $maths$, \(maths\)
 *   blocks   $$maths$$, ```lang code```, ```table rows```, ```sketch shapes```, ```graph y = …```, "| a | b |" tables
 * Maths is typeset by KaTeX (MIT, runs on the device, works offline). Drawings go through the same
 * validators as Learn's diagrams, so nothing the model writes is run as code or inserted as markup.
 */

// ---------- maths ----------

/** A backslash command mangled by JSON escaping ("\frac" → form feed + "rac") turned back into the command */
function repairTex(tex: string): string {
  return tex
    .replace(/\f/g, "\\f")
    .replace(/\x08/g, "\\b")
    .replace(/\t/g, "\\t")
    .replace(/\r/g, "\\r")
    .replace(/\v/g, "\\v")
    .replace(/\n(?=[a-zA-Z])/g, "\\n");
}

const texCache = new Map<string, string | null>();
function texHtml(tex: string, display: boolean): string | null {
  const key = `${display ? "D" : "I"}${tex}`;
  if (texCache.has(key)) return texCache.get(key)!;
  let html: string | null;
  try {
    html = katex.renderToString(repairTex(tex), { displayMode: display, throwOnError: true, trust: false, strict: "ignore", maxSize: 20, maxExpand: 300, output: "htmlAndMathml" });
  } catch {
    html = null;
  }
  if (texCache.size > 600) texCache.clear();
  texCache.set(key, html);
  return html;
}

/** Typeset maths. KaTeX's own markup is the only HTML inserted here (trust off, so no links or commands that load anything). */
function TeX({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = texHtml(tex, display);
  if (html === null) return <code className="rx-ic">{tex}</code>;
  return display ? <div className="rx-math-block" dangerouslySetInnerHTML={{ __html: html }} /> : <span className="rx-m" dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * A formula block: LaTeX typeset as display maths. Plain formulas ("F = m × a") read fine as LaTeX too;
 * anything KaTeX can't read shows the fallback.
 */
export function TeXBlock({ tex, fallback }: { tex: string; fallback: ReactNode }) {
  const clean = tex.trim().replace(/^\$\$?|\$\$?$/g, "");
  const html = texHtml(clean.replace(/×/g, "\\times ").replace(/÷/g, "\\div ").replace(/−/g, "-"), true);
  return html === null ? <>{fallback}</> : <div className="rx-math-block ln-formula-tex" dangerouslySetInnerHTML={{ __html: html }} />;
}

// ---------- inline ----------

type Piece = { k: "t" | "b" | "c" | "m" | "md"; v: string };

/** Split a line into text, **bold**, `code` and maths. "$5 and $10" stays text (pandoc's rules for $). */
function inlinePieces(line: string): Piece[] {
  // Text saved before parseJson fixed LaTeX escapes: "\text" arrived as a tab + "ext", "\rightarrow" as CR + "ightarrow"
  const s = restoreTexControls(line);
  const out: Piece[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ k: "t", v: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    if (s[i] === "`") {
      const j = s.indexOf("`", i + 1);
      if (j > i + 1) {
        flush();
        out.push({ k: "c", v: s.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
    }
    if (s.startsWith("$$", i)) {
      const j = s.indexOf("$$", i + 2);
      if (j > i + 2) {
        flush();
        out.push({ k: "md", v: s.slice(i + 2, j) });
        i = j + 2;
        continue;
      }
    }
    if (s.startsWith("\\(", i)) {
      const j = s.indexOf("\\)", i + 2);
      if (j > i + 2) {
        flush();
        out.push({ k: "m", v: s.slice(i + 2, j) });
        i = j + 2;
        continue;
      }
    }
    if (s[i] === "$" && s[i + 1] && !/\s/.test(s[i + 1])) {
      let j = s.indexOf("$", i + 1);
      while (j > 0 && (/\s/.test(s[j - 1]) || /\d/.test(s[j + 1] || "") || s[j - 1] === "\\")) j = s.indexOf("$", j + 1);
      if (j > i + 1) {
        flush();
        out.push({ k: "m", v: s.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
    }
    // "$ -373.15 \text{ } ^\circ\text{C}$": spaces inside the dollars, but plainly LaTeX (a command, ^ or _), so still maths
    if (s[i] === "$" && /\s/.test(s[i + 1] || "")) {
      const j = s.indexOf("$", i + 1);
      const tex = j > 0 ? s.slice(i + 1, j) : "";
      if (tex.trim() && /\\[a-zA-Z]|[\^_]/.test(tex) && s[j - 1] !== "\\") {
        flush();
        out.push({ k: "m", v: tex.trim() });
        i = j + 1;
        continue;
      }
    }
    if (s.startsWith("**", i)) {
      const j = s.indexOf("**", i + 2);
      if (j > i + 2) {
        flush();
        out.push({ k: "b", v: s.slice(i + 2, j) });
        i = j + 2;
        continue;
      }
    }
    buf += s[i];
    i++;
  }
  flush();
  return out.flatMap((p) => (p.k === "t" ? bareTex(p.v) : [p]));
}

/** LaTeX without its $ signs: a command (\frac), a subscript (P_1, V_{max}) or a power (x^2, 10^{-3}) */
const TEX_CORE = /\\[a-zA-Z]+|(?:^|[^A-Za-z])[A-Za-z]{1,3}_(?:\{|[A-Za-z0-9])|[A-Za-z0-9)}]\^(?:\{|-?[A-Za-z0-9])/;
/** What sits between such bits in an equation: an operator, a number, a single letter */
const TEX_JOIN = /^(?:[=+\-−×÷*/<>≤≥≈]+|[-−]?\d+(?:\.\d+)?[.,;:]?|[A-Za-z][.,;:]?)$/;
const balanced = (t: string) => {
  let n = 0;
  for (const ch of t) {
    n += ch === "{" ? 1 : ch === "}" ? -1 : 0;
    if (n < 0) return false;
  }
  return n === 0;
};

/**
 * The model sometimes writes maths with no $ around it ("P_2 = \frac{P_1 V_1}{V_2}"), which would show as raw
 * LaTeX. Find each run of words that holds a LaTeX bit (with the operators, numbers and single letters around
 * it) and typeset that run; the words around it ("atm", "and") stay text.
 */
function bareTex(text: string): Piece[] {
  if (!TEX_CORE.test(text)) return [{ k: "t", v: text }];
  const words = text.split(/(\s+)/);
  const out: Piece[] = [];
  let buf = "";
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (!w.trim() || !TEX_CORE.test(w)) {
      buf += w;
      i++;
      continue;
    }
    // Grow a run around this word: back over joiners already in the text buffer, then forward
    let start = i;
    while (start - 2 >= 0 && TEX_JOIN.test(words[start - 2]) && !/[A-Za-z]{2}/.test(words[start - 2])) start -= 2;
    let end = i;
    while (end + 2 < words.length && (TEX_CORE.test(words[end + 2]) || TEX_JOIN.test(words[end + 2]))) end += 2;
    // Never start on an operator; never end on an operator or a lone letter ("= 2.0 L" keeps "L" as text)
    while (start < i && /^[=+\-−×÷*/<>≤≥≈]+$/.test(words[start])) start += 2;
    while (end > i && (/^[=+\-−×÷*/<>≤≥≈]+$/.test(words[end]) || /^[A-Za-z][.,;:]?$/.test(words[end]))) end -= 2;
    let tex = words.slice(start, end + 1).join("");
    const tail = /[.,;:!?]+$/.exec(tex)?.[0] || "";
    tex = tex.slice(0, tex.length - tail.length);
    if (!balanced(tex)) {
      buf += w;
      i++;
      continue;
    }
    // The words the run took back out of the buffer
    const back = words.slice(start, i).join("");
    buf = buf.slice(0, buf.length - back.length);
    if (buf) out.push({ k: "t", v: buf });
    out.push({ k: "m", v: tex });
    buf = tail;
    i = end + 1;
  }
  if (buf) out.push({ k: "t", v: buf });
  return out;
}

const FENCE_RE = /```[^\n]*\n?[\s\S]*?(```|$)/g;

/** One line of AI text: bold, inline code and maths. Bigger blocks are left out (use <Rich> where they can show). */
export function Inline({ text }: { text: string }): ReactNode {
  const pieces = useMemo(() => inlinePieces(text.replace(FENCE_RE, " ").replace(/\s*\n\s*/g, " ")), [text]);
  return (
    <>
      {pieces.map((p, i) => {
        if (p.k === "t") return p.v;
        if (p.k === "c") return <code key={i} className="rx-ic">{p.v}</code>;
        if (p.k === "m") return <TeX key={i} tex={p.v} />;
        if (p.k === "md") return <TeX key={i} tex={p.v} />;
        return (
          <b key={i}>
            <Inline text={p.v} />
          </b>
        );
      })}
    </>
  );
}

// ---------- blocks ----------

/** Code with a copy button (shared with Learn) */
export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard
      ?.writeText(code)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {});
  };
  return (
    <figure className="ln-code">
      <figcaption className="ln-code-bar">
        <span>{language || "Code"}</span>
        <button type="button" className="ln-code-copy" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </figcaption>
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
    </figure>
  );
}

/** A table (shared with Learn). Cells can hold bold, code and maths. */
export function TableBlock({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <figure className="ln-table">
      <div className="ln-table-scroll" tabIndex={0}>
        <table>
          {title && <caption>{title}</caption>}
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col">
                  <Inline text={h} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, k) =>
                  k === 0 ? (
                    <th key={k} scope="row">
                      <Inline text={c} />
                    </th>
                  ) : (
                    <td key={k}>
                      <Inline text={c} />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

type Block =
  | { k: "p"; lines: string[] }
  | { k: "math"; tex: string }
  | { k: "code"; lang: string; code: string }
  | { k: "fig"; node: "sketch" | "graph" | "boxes" | "mermaid" | "jsxgraph" | "molecule"; lines: string[] }
  | { k: "table"; title: string; lines: string[] };

/** "title: …" and "caption: …" lines of a fenced drawing, and the rest */
function meta(lines: string[]) {
  const pick = (key: string) => lines.find((l) => l.toLowerCase().startsWith(`${key}:`))?.slice(key.length + 1).trim() || "";
  return { title: pick("title"), caption: pick("caption"), rest: lines.filter((l) => !/^(title|caption):/i.test(l)) };
}

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (para.some((l) => l.trim())) out.push({ k: "p", lines: para.filter((l) => l.trim()) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*```\s*([\w+#.-]*)\s*$/.exec(line);
    if (fence) {
      endPara();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) body.push(lines[i++]);
      const lang = fence[1].toLowerCase();
      if (lang === "sketch" || lang === "graph" || lang === "boxes" || lang === "mermaid" || lang === "jsxgraph" || lang === "molecule") out.push({ k: "fig", node: lang, lines: body.map((l) => (lang === "mermaid" ? l.trimEnd() : l.trim())).filter((l) => l.trim()) });
      else if (lang === "table") {
        const m = meta(body.map((l) => l.trim()).filter(Boolean));
        out.push({ k: "table", title: m.title, lines: m.rest });
      } else if (lang === "math" || lang === "latex" || lang === "tex") out.push({ k: "math", tex: body.join("\n") });
      else out.push({ k: "code", lang, code: body.join("\n").replace(/^\n+|\n+$/g, "") });
      continue;
    }
    const t = line.trim();
    if (t.startsWith("$$")) {
      endPara();
      const one = t.length > 4 && t.endsWith("$$") ? t.slice(2, -2) : null;
      if (one !== null) {
        out.push({ k: "math", tex: one });
        continue;
      }
      const body = [t.slice(2)];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith("$$")) body.push(lines[i++]);
      if (i < lines.length) body.push(lines[i].trim().slice(0, -2));
      out.push({ k: "math", tex: body.join("\n") });
      continue;
    }
    // Markdown table: two or more "|" lines in a row
    if (t.startsWith("|") && (lines[i + 1] || "").trim().startsWith("|")) {
      endPara();
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++].trim());
      i--;
      out.push({ k: "table", title: "", lines: rows });
      continue;
    }
    if (!t) endPara();
    else para.push(t);
  }
  endPara();
  return out;
}

function RichBlock({ b, flow }: { b: Block; flow: boolean }) {
  if (b.k === "p") {
    const body = b.lines.map((l, i) => (
      <span key={i}>
        {i > 0 && <br />}
        <Inline text={l} />
      </span>
    ));
    return flow ? <span className="rx-flow">{body}</span> : <p>{body}</p>;
  }
  if (b.k === "math") return <TeX tex={b.tex} display />;
  if (b.k === "code") return b.code.trim() ? <CodeBlock code={b.code} language={b.lang || undefined} /> : null;
  if (b.k === "table") {
    const t = toTable(b.title, b.lines);
    return t ? <TableBlock title={t.title} head={t.head} rows={t.rows} /> : null;
  }
  const m = meta(b.lines);
  const d = toDiagram({ type: b.node, title: m.title, caption: m.caption, shapes: m.rest });
  return d ? <DiagramFigure diagram={d} /> : null;
}

/**
 * AI text with everything it can hold: paragraphs, maths, code, tables, sketches and graphs.
 * Renders a <div>, so put it where block content is allowed (not inside <p> or <button>).
 */
export function Rich({ text, className }: { text: string; className?: string }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  return (
    <div className={`rx${className ? ` ${className}` : ""}`}>
      {blocks.map((b, i) => (
        <RichBlock key={i} b={b} flow={false} />
      ))}
    </div>
  );
}

// ---------- plain text (read aloud, copy, word counts) ----------

/** Maths read as words: "\frac{a}{b}" → "a over b", "x^2" → "x squared" */
function texWords(tex: string): string {
  return repairTex(tex)
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1 over $2")
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "square root of $1")
    .replace(/\^\{?2\}?/g, " squared")
    .replace(/\^\{?3\}?/g, " cubed")
    .replace(/\^\{([^{}]*)\}|\^(\S)/g, " to the power $1$2")
    .replace(/_\{([^{}]*)\}|_(\S)/g, " $1$2")
    .replace(/\\(times|cdot)/g, " times ")
    .replace(/\\(le|leq)\b/g, " at most ")
    .replace(/\\(ge|geq)\b/g, " at least ")
    .replace(/\\ne(q)?\b/g, " not equal to ")
    .replace(/\\pi\b/g, " pi ")
    .replace(/\\([a-zA-Z]+)/g, " $1 ")
    .replace(/[{}\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** AI text as plain words: markup removed, maths spelled out, code and drawings left out */
export function richPlain(text: string): string {
  return parseBlocks(text)
    .map((b) => {
      if (b.k === "p") return b.lines.map((l) => inlinePieces(l).map((p) => (p.k === "m" || p.k === "md" ? texWords(p.v) : p.k === "b" ? richPlain(p.v) : p.v)).join("")).join(" ");
      if (b.k === "math") return texWords(b.tex);
      if (b.k === "table")
        return b.lines
          .filter((l) => !/^[\s|:-]+$/.test(l))
          .map((l) => l.split("|").map((c) => c.trim()).filter(Boolean).join(", "))
          .join(". ");
      return "";
    })
    .filter(Boolean)
    .join(" ");
}
