import type { ReactNode } from "react";
import Link from "next/link";
import type { ToolMode } from "@/types";
import { homeWithMode, PATHS } from "@/lib/routes";
import { ChipIcon, CloudIcon, TOOL_ICONS } from "@/components/sites/scholia/icons";
import { Inline, richPlain } from "@/components/sites/scholia/rich/rich-text";
import { RecentForTool } from "./recent-for-tool";

/** Pieces shared by the result pages (Learn, Summary, Quiz, Flashcards): header chips, speaker, "keep learning" cards. */

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

export const CHIP_ICONS = {
  language: svg(
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
    </>,
  ),
  source: svg(
    <>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    </>,
  ),
  level: svg(
    <>
      <path d="M3 3v18h18" />
      <path d="m19 9-5 5-4-4-3 3" />
    </>,
  ),
  cards: svg(
    <>
      <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
    </>,
  ),
  book: svg(
    <>
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </>,
  ),
  questions: svg(
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </>,
  ),
};

export function MetaChip({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="fc-meta-chip">
      {icon}
      {children}
    </span>
  );
}

/** "Made on-device in 1.1s" */
export function RanBadge({ where, title, device, cloud, seconds }: { where: "device" | "cloud"; title: string; device: string; cloud: string; seconds?: string }) {
  const Icon = where === "cloud" ? CloudIcon : ChipIcon;
  return (
    <span className="fc-ran" title={title}>
      <span className="ic">
        <Icon strokeWidth={2.4} aria-hidden={undefined} />
      </span>
      {where === "cloud" ? cloud : device}
      {seconds ? ` in ${seconds}s` : ""}
    </span>
  );
}

export const SPEAKER_PATHS = (
  <>
    <path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5Z" />
    <path d="M16 9a5 5 0 0 1 0 6" />
    <path d="M19.4 18.4a9 9 0 0 0 0-12.8" />
  </>
);

/** Read-aloud button with the little equalizer that animates while it reads */
export function Speaker({ className, on, label, onClick, tabIndex }: { className: string; on: boolean; label: string; onClick: () => void; tabIndex?: number }) {
  return (
    <button type="button" className={`${className}${on ? " on" : ""}`} aria-label={label} title="Read aloud" aria-pressed={on} tabIndex={tabIndex} onClick={onClick}>
      {svg(SPEAKER_PATHS)}
      <span className="spk-eq" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}

/** A "Keep learning" card (Learn / Quiz / Flashcards hand-offs) */
export function NextCard({ id, k, t, d, icon, onClick }: { id?: string; k: string; t: string; d: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button type="button" id={id} className="qz-next-card" onClick={onClick}>
      <span className="qz-next-ic">{icon}</span>
      <span className="min-w-0">
        <span className="qz-next-k">{k}</span>
        <span className="qz-next-t">{t}</span>
        <span className="qz-next-d">{d}</span>
      </span>
      <svg className="qz-next-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m9 18 6-6-6-6" />
      </svg>
    </button>
  );
}

export const NEXT_ICONS = {
  learn: svg(
    <>
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
      <path d="M9 18h6" />
      <path d="M10 22h4" />
    </>,
  ),
  quiz: CHIP_ICONS.questions,
  flashcards: svg(
    <>
      <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </>,
  ),
};

/** "**bold**" -> <b>bold</b> */
/** One line of AI text: **bold**, `code` and $maths$ (see rich/rich-text.tsx) */
export function Bold({ text }: { text: string }) {
  return <Inline text={text} />;
}
/** AI text as plain words, for reading aloud, copying and counting */
export const plain = (s: string) => richPlain(s);

const EMPTY_TITLE: Record<ToolMode, string> = { learn: "No lesson yet", summary: "No summary yet", quiz: "No quiz yet", flashcards: "No flashcards yet" };
const EMPTY_ASK: Record<ToolMode, string> = {
  learn: "Tell Scholia what you want to learn and it will write a step-by-step lesson for you.",
  summary: "Paste your notes or add a document and Scholia will summarize it for you.",
  quiz: "Give Scholia a topic or your notes and it will write a quiz to test you.",
  flashcards: "Give Scholia a topic or your notes and it will make flashcards for you.",
};

const EMPTY_NAME: Record<ToolMode, string> = { learn: "lesson", summary: "summary", quiz: "quiz", flashcards: "set of flashcards" };

/**
 * Shown on a tool page when there's nothing to show: the bare page (with your recent ones of this kind to pick up),
 * a link to an item that isn't in your library (`missing`), or the AI couldn't write it (`error`).
 */
export function EmptyResult({ tool, error, missing }: { tool: ToolMode; error?: string; missing?: boolean }) {
  const Icon = TOOL_ICONS[tool];
  const title = error ? "Scholia couldn’t make this" : missing ? `This ${EMPTY_NAME[tool]} isn’t here` : EMPTY_TITLE[tool];
  const text = error || (missing ? `It isn’t in your library on this device. It may have been deleted, or saved under another account.` : EMPTY_ASK[tool]);
  const btn = "inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium transition-colors";
  return (
    <div className="flex min-h-80 flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-200 dark:border-surface-container-high bg-gray-50/50 dark:bg-surface-container/30 p-12 max-sm:px-5 text-center">
      <Icon className="mb-4 h-12 w-12 text-gray-400 dark:text-gray-500" strokeWidth="1.5" aria-hidden={undefined} />
      <h2 className="mb-2 text-lg font-semibold text-brand-dark dark:text-white">{title}</h2>
      <p className="mb-6 max-w-md text-sm text-gray-500 dark:text-gray-400">{text}</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link href={homeWithMode(tool)} className={`${btn} bg-brand-primary text-white hover:bg-indigo-700`}>
          {error ? "Try again" : missing ? `Make a new ${tool === "flashcards" ? "deck" : EMPTY_NAME[tool]}` : "Start studying"}
        </Link>
        {missing && (
          <Link href={PATHS.library} className={`${btn} border border-gray-200 bg-white text-brand-dark hover:bg-gray-50 dark:border-surface-container-high dark:bg-surface-container dark:text-white dark:hover:bg-surface-container-high`}>
            Open library
          </Link>
        )}
      </div>
      {!error && <RecentForTool tool={tool} />}
    </div>
  );
}
