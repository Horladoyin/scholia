"use client";

import { useState, type ReactNode } from "react";
import type { LessonBlock, LessonCheck, LessonPart as Part } from "@/types";
import type { PartState } from "@/hooks/use-lesson";
import { Bold, Speaker } from "@/components/sites/scholia/result/result-parts";
import { DiagramFigure } from "./diagram";
import { CodeBlock, TableBlock, TeXBlock } from "@/components/sites/scholia/rich/rich-text";
import { ChipIcon, CloudIcon } from "@/components/sites/scholia/icons";
import { useSettings } from "@/hooks/use-settings";

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const NOTE_LABEL: Record<"example" | "tip" | "mistake" | "remember", string> = {
  example: "Picture it",
  tip: "Shortcut",
  mistake: "Easy to get wrong",
  remember: "Hold on to this",
};

/** A worked example: the steps appear one at a time, so you can try the next one first */
function Steps({ title, steps }: { title: string; steps: string[] }) {
  const [shown, setShown] = useState(1);
  const all = shown >= steps.length;
  return (
    <div className="ln-steps">
      <p className="ln-steps-k">Worked example</p>
      <p className="ln-steps-q">
        <Bold text={title} />
      </p>
      <ol className="ln-steps-list">
        {steps.slice(0, shown).map((s, i) => (
          <li key={i} className="ln-step-in">
            <span className="ln-step-n">{i + 1}</span>
            <span>
              <Bold text={s} />
            </span>
          </li>
        ))}
      </ol>
      {!all && (
        <div className="ln-steps-more">
          <button type="button" className="fc-btn" onClick={() => setShown((n) => n + 1)}>
            Show step {shown + 1}
          </button>
          <button type="button" className="ln-link" onClick={() => setShown(steps.length)}>
            Show all
          </button>
          <span className="ln-steps-hint">Try the next step yourself first.</span>
        </div>
      )}
    </div>
  );
}

/** "F_1 × d_1" → F₁ × d₁: subscripts written with an underscore are drawn as subscripts */
function formula(text: string): ReactNode {
  return text.split(/(_\{[^}]*\}|_[A-Za-z0-9]+)/).map((bit, i) =>
    bit.startsWith("_") ? <sub key={i}>{bit.replace(/^_\{?|\}$/g, "")}</sub> : bit,
  );
}

function Block({ b }: { b: LessonBlock }) {
  if (b.kind === "text")
    return (
      <p className="ln-text">
        <Bold text={b.text} />
      </p>
    );
  if (b.kind === "define")
    return (
      <dl className="ln-note ln-define">
        <dt className="ln-note-k">{defineKind(b.term)}</dt>
        <dd className="ln-note-t">
          <b>
            <Bold text={b.term} />
          </b>
          {": "}
          <Bold text={b.meaning} />
        </dd>
      </dl>
    );
  if (b.kind === "callout")
    return (
      <div className={`ln-note ln-${b.tone}`}>
        <b className="ln-note-k">{NOTE_LABEL[b.tone]}</b>
        <p className="ln-note-t">
          <Bold text={b.text} />
        </p>
      </div>
    );
  if (b.kind === "formula")
    return (
      <div className="ln-formula">
        <TeXBlock tex={b.text} fallback={<p className="ln-formula-f">{formula(b.text)}</p>} />
        {b.note && (
          <p className="ln-formula-n">
            <Bold text={b.note} />
          </p>
        )}
      </div>
    );
  if (b.kind === "steps") return <Steps title={b.title} steps={b.steps} />;
  if (b.kind === "list")
    return (
      <div className="ln-list">
        <p className="ln-text">
          <Bold text={b.text} />
        </p>
        <ul className="ln-list-items">
          {b.items.map((s, i) => (
            <li key={i}>
              <Bold text={s} />
            </li>
          ))}
        </ul>
      </div>
    );
  if (b.kind === "code") return <CodeBlock code={b.code} language={b.language} />;
  if (b.kind === "table") return <TableBlock title={b.title} head={b.head} rows={b.rows} />;
  return <DiagramFigure diagram={b.diagram} />;
}

function Check({ check, picked, onPick, onExplain, explaining }: { check: LessonCheck; picked: number | null; onPick: (i: number) => void; onExplain: () => void; explaining: boolean }) {
  const done = picked !== null;
  const right = picked === check.answer;
  return (
    <div className="ln-check">
      <p className="ln-check-k">Check yourself</p>
      <p className="ln-check-q">
        <Bold text={check.question} />
      </p>
      <div className="ln-check-opts" role="group" aria-label="Answers">
        {check.options.map((o, i) => {
          const state = !done ? "" : i === check.answer ? " right" : i === picked ? " wrong" : " dim";
          return (
            <button key={i} type="button" className={`ln-opt${state}`} disabled={done} aria-pressed={picked === i} onClick={() => onPick(i)}>
              <span className="ln-opt-l">{String.fromCharCode(65 + i)}</span>
              <span>
                <Bold text={o} />
              </span>
            </button>
          );
        })}
      </div>
      {done && (
        <div className={`ln-check-why${right ? " right" : " wrong"}`} role="status">
          <b>{right ? "Right." : "Not quite."}</b> <Bold text={check.why} />
          {!right && (
            <button type="button" className="ln-link ml-1" disabled={explaining} onClick={onExplain}>
              {explaining ? "Explaining it another way…" : "Explain it another way"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export interface LessonPartProps {
  index: number;
  heading: string;
  part: Part | null;
  state: PartState;
  picked: number | null;
  rewriting?: "simpler" | "deeper";
  error?: string;
  speaking: boolean;
  canSpeak: boolean;
  onSpeak: () => void;
  onPick: (option: number) => void;
  onRewrite: (how: "simpler" | "deeper") => void;
  onRetry: () => void;
}

/** A define block names a term, or states a law: "Newton's first law" shows as Law, "Pythagorean theorem" as Theorem */
const defineKind = (term: string) => {
  const m = term.toLowerCase().match(/\b(law|theorem|principle|rule|postulate|axiom|equation)s?\b/);
  return m ? m[1][0].toUpperCase() + m[1].slice(1) : "Definition";
};

export function LessonPartCard({ index, heading, part, state, picked, rewriting, error, speaking, canSpeak, onSpeak, onPick, onRewrite, onRetry }: LessonPartProps) {
  const { settings } = useSettings();
  return (
    <section id={`part-${index + 1}`} className="ln-part" aria-busy={state === "writing" || !!rewriting}>
      <header className="ln-part-head">
        <div className="min-w-0">
          <p className="ln-part-k">
            Part {index + 1}
            {part?.simpler && <span className="ln-part-tag">Explained another way</span>}
            {part && settings.showRunBadge !== false && (
              <span className="ln-part-tag ln-part-where" title={part.stalled ? `Gemini Nano ${part.stalled}, so this part was written in the cloud` : undefined}>
                {part.where === "cloud" ? <CloudIcon /> : <ChipIcon />}
                {part.where === "cloud" ? (part.stalled ? "Cloud, after Gemini Nano stalled" : "Cloud") : "On-device"}
              </span>
            )}
          </p>
          <h2 className="ln-part-h">{heading}</h2>
        </div>
        {part && canSpeak && <Speaker className="sm-speak" on={speaking} label={`Read part ${index + 1} aloud`} onClick={onSpeak} />}
      </header>

      {!part && state === "offline" && (
        <div className="ln-wait">
          <span className="ln-wait-dot" aria-hidden="true" />
          Waiting for a connection. This part is written as soon as you’re back online.
        </div>
      )}
      {!part && state === "error" && (
        <div className="ln-wait ln-wait-error">
          This part couldn’t be written.
          <button type="button" className="ln-link" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
      {!part && (state === "writing" || state === "idle") && (
        <div className="ln-skel-wrap" aria-label={state === "writing" ? "Writing this part" : "Coming up"}>
          <p className="ln-writing">{state === "writing" ? "Writing this part…" : "Up next"}</p>
          <div className="fc-skel h-4 mb-2.5" />
          <div className="fc-skel h-4 w-11/12 mb-2.5" />
          <div className="fc-skel h-4 w-4/5" />
        </div>
      )}

      {part && (
        <div className={`ln-blocks${rewriting === "simpler" ? " ln-dim" : ""}`}>
          {part.blocks.map((b, i) => (
            <Block key={`${i}-${b.kind}`} b={b} />
          ))}
          {rewriting === "deeper" && (
            <div className="ln-skel-wrap">
              <p className="ln-writing">Going deeper…</p>
              <div className="fc-skel h-4 mb-2.5" />
              <div className="fc-skel h-4 w-4/5" />
            </div>
          )}
        </div>
      )}

      {part?.check && <Check check={part.check} picked={picked} onPick={onPick} onExplain={() => onRewrite("simpler")} explaining={rewriting === "simpler"} />}

      {part && (
        <div className="ln-actions">
          <button type="button" className="fc-btn" disabled={!!rewriting} onClick={() => onRewrite("simpler")}>
            {svg(
              <>
                <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                <path d="M21 3v5h-5" />
              </>,
            )}
            {rewriting === "simpler" ? "Rewriting…" : "Explain it another way"}
          </button>
          <button type="button" className="fc-btn" disabled={!!rewriting} onClick={() => onRewrite("deeper")}>
            {svg(
              <>
                <path d="M12 5v14" />
                <path d="m19 12-7 7-7-7" />
              </>,
            )}
            {rewriting === "deeper" ? "Going deeper…" : "Go deeper"}
          </button>
          {error && <p className="ln-part-error" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}
