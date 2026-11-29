"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Deck } from "@/types";
import { homeWithMode } from "@/lib/routes";
import { useStudyRequest, type StudyRequest } from "@/hooks/use-study-request";
import { deckGenerator } from "@/lib/ai/study";
import { useItemId } from "@/hooks/use-item-id";
import { useSpeakers, useStopVoiceOnLeave } from "@/hooks/use-voice";
import { ChevronLeftIcon } from "@/components/sites/scholia/icons";
import { CHIP_ICONS, EmptyResult, MetaChip, RanBadge, SPEAKER_PATHS, Bold, plain } from "@/components/sites/scholia/result/result-parts";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";
import { Rich } from "@/components/sites/scholia/rich/rich-text";

type Status = "know" | "learning" | null;
type View = "study" | "done";
const SRC: Record<string, string> = { text: "From text", document: "From a document", image: "From an image", quiz: "From your quiz", guide: "From your study guide", summary: "From your summary" };
const STATUS_NAME = { know: "known", learning: "still learning" };

// The cards the AI made for this request, or ones handed over ready-made (e.g. from a quiz)
function pickDeck(req: StudyRequest): { deck: Deck } | null {
  if (!Array.isArray(req.cards) || !req.cards.length) return null;
  return { deck: { title: req.title || "Your flashcards", cards: req.cards } };
}

const SpeakIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {SPEAKER_PATHS}
  </svg>
);
const Eq = () => (
  <span className="spk-eq" aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
  </span>
);

export function FlashcardsView() {
  // Which one: its link (?id=…), or a new one just asked for on Home
  const { id, reader } = useItemId();
  const { req, phase, missing } = useStudyRequest("flashcards", deckGenerator, id);
  const picked = useMemo(() => (req ? pickDeck(req) : null), [req]);
  const opts = { count: "10", difficulty: "Medium", language: "Auto", ...(req?.options || {}) };
  const cards = useMemo(() => (picked ? picked.deck.cards.slice(0, parseInt(opts.count, 10) || 10).map(([term, def], id) => ({ id, term, def })) : []), [picked, opts.count]);
  const where = req?.route === "cloud" ? "cloud" : "device";
  const speakers = useSpeakers(opts.language);
  useStopVoiceOnLeave();

  const [status, setStatus] = useState<Status[]>([]);
  const [order, setOrder] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [defFirst, setDefFirst] = useState(false);
  const [view, setView] = useState<View>("study");
  const cardRef = useRef<HTMLDivElement>(null);
  const jumpRef = useRef<HTMLElement>(null);

  function start(ids: number[]) {
    speakers.stop();
    setOrder(ids);
    setPos(0);
    setFlipped(false);
    setStatus((s) => {
      const next = cards.map((_, i) => s[i] ?? null);
      ids.forEach((id) => (next[id] = null));
      return next;
    });
    setView("study");
    requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true }));
  }

  // The deck is ready: start a round with every card
  useEffect(() => {
    if (phase !== "ready" || !cards.length) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus(cards.map(() => null));
    setOrder(cards.map((c) => c.id));
    setPos(0);
    setFlipped(false);
    setView("study");
    requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true }));
  }, [phase, cards]);

  useEffect(() => {
    if (picked) document.title = `${picked.deck.title} · Flashcards · Scholia`;
  }, [picked]);

  const current = cards[order[pos]];
  const [T, D] = req?.inputType === "quiz" ? ["Question", "Answer"] : ["Term", "Definition"];
  const front = current ? (defFirst ? current.def : current.term) : "";
  const back = current ? (defFirst ? current.term : current.def) : "";

  function moveTo(n: number) {
    speakers.stop();
    setPos(n);
    setFlipped(false);
  }
  function finish(st: Status[]) {
    speakers.stop();
    setStatus(st);
    setView("done");
  }
  function go(d: number, st = status) {
    const n = pos + d;
    if (n < 0) return;
    if (n >= order.length) return finish(st);
    moveTo(n);
    if (st !== status) setStatus(st);
  }
  function rate(s: Status) {
    const next = [...status];
    next[order[pos]] = s;
    go(1, next);
  }
  function flip() {
    speakers.stop();
    setFlipped((f) => !f);
  }
  function speak(side: "front" | "back") {
    speakers.toggle(side, plain(side === "front" ? front : back));
  }

  // Keyboard: Space/Enter flip, arrows move, 1 / 2 rate, S reads aloud
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyRef.current = (e) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (phase !== "ready" || view !== "study" || !current || t.closest("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " " || e.key === "Enter") {
        if (t.closest("button, a")) return;
        e.preventDefault();
        flip();
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "1") rate("learning");
      else if (e.key === "2") rate("know");
      else if (e.key === "s" || e.key === "S") speak(flipped ? "back" : "front");
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  // Keep the current card's number in view when the row scrolls (big decks)
  useEffect(() => {
    const row = jumpRef.current;
    const b = row?.children[pos] as HTMLElement | undefined;
    if (row && b && (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = b.offsetLeft - row.clientWidth / 2;
  }, [pos, order]);

  const known = status.filter((s) => s === "know").length;
  const learningCount = status.filter((s) => s === "learning").length;
  const inRound = order.map((id) => status[id]);
  const roundKnow = inRound.filter((s) => s === "know").length;
  const roundLearning = inRound.filter((s) => s === "learning").length;
  const why = picked ? req?.reason || "" : "";
  const ready = phase === "ready" && !!current;

  const speakerBtn = (side: "front" | "back") =>
    speakers.show && (
      <button
        type="button"
        className={`fc-speak${speakers.on(side) ? " on" : ""}`}
        aria-label={speakers.on(side) ? "Stop reading" : "Read this side aloud"}
        title="Read aloud (S)"
        aria-keyshortcuts="S"
        aria-pressed={speakers.on(side)}
        tabIndex={(side === "back") === flipped ? 0 : -1}
      >
        <SpeakIcon />
        <Eq />
      </button>
    );

  return (
    <div className="bg-main-wrapper min-h-full flex flex-col">
      {reader}
      <PageMotif />
      <main className="grow w-full relative z-10 py-6 md:py-8">
        <div className="mx-auto w-full max-w-5xl px-4 md:px-8">
          {/* Top bar */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <Link
              href={homeWithMode("flashcards")}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-brand-primary dark:hover:text-indigo-300 transition-colors"
            >
              <ChevronLeftIcon width={16} height={16} aria-hidden={undefined} /> New flashcards{" "}
            </Link>
            <div className={`flex items-center gap-2${ready ? "" : " invisible"}`}>
              <button
                type="button"
                className="fc-btn"
                title="Shuffle"
                onClick={() => {
                  const o = [...order];
                  for (let i = o.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [o[i], o[j]] = [o[j], o[i]];
                  }
                  speakers.stop();
                  setOrder(o);
                  setPos(0);
                  setFlipped(false);
                  setView("study");
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m18 14 4 4-4 4" />
                  <path d="m18 2 4 4-4 4" />
                  <path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22" />
                  <path d="M2 6h1.972a4 4 0 0 1 3.6 2.2" />
                  <path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" />
                </svg>
                <span className="hidden sm:inline">Shuffle</span>
              </button>
              <button
                type="button"
                className={`fc-btn${defFirst ? " primary" : ""}`}
                title="Show the definition first"
                aria-pressed={defFirst}
                onClick={() => {
                  speakers.stop();
                  setDefFirst((v) => !v);
                  setFlipped(false);
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m16 3 4 4-4 4" />
                  <path d="M20 7H4" />
                  <path d="m8 21-4-4 4-4" />
                  <path d="M4 17h16" />
                </svg>
                <span className="hidden sm:inline">Definition first</span>
              </button>
              <button type="button" className="fc-btn" title="Start over" onClick={() => start(cards.map((c) => c.id))}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
                <span className="hidden sm:inline">Restart</span>
              </button>
            </div>
          </div>

          {/* Deck header */}
          <div className="mb-6">
            <h1 className="mb-3 text-[1.75rem] md:text-[2.1rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">{picked ? picked.deck.title : "Flashcards"}</h1>
            <div className="flex flex-wrap items-center gap-2">
              {req && picked && (
                <>
                  <RanBadge where={where} title="Where this deck was made" device="Made on-device" cloud="Made in the cloud" seconds={req.seconds} />
                  <MetaChip icon={CHIP_ICONS.cards}>{`${cards.length} cards`}</MetaChip>
                  <MetaChip icon={CHIP_ICONS.level}>{opts.difficulty}</MetaChip>
                  {opts.language !== "Auto" && <MetaChip icon={CHIP_ICONS.language}>{opts.language}</MetaChip>}
                  {req.inputType && SRC[req.inputType] && <MetaChip icon={CHIP_ICONS.source}>{SRC[req.inputType]}</MetaChip>}
                </>
              )}
            </div>
            {why && <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{why}</p>}
          </div>

          {/* Loading (while the deck is being made) */}
          {phase === "loading" && (
            <div>
              <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{req ? `Making ${req.options?.count ? `${req.options.count} flashcards` : "your flashcards"} ${where === "cloud" ? "in the cloud" : "on your device"}…` : "Opening from your library…"}</p>
              <div className="fc-skel mb-6" style={{ height: "52px", borderRadius: "14px" }} />
              <div className="fc-skel" style={{ height: "clamp(220px, calc(100vh - 380px), 340px)", borderRadius: "16px" }} />
            </div>
          )}

          {/* Nothing made: opened directly, or the AI couldn't make it */}
          {phase === "ready" && !picked && <EmptyResult tool="flashcards" error={req?.error} missing={missing} />}

          {/* Study view */}
          {ready && view === "study" && (
            <div>
              {/* Study toolbar: counts | jump to any card (solid blue = done, ring = current) | ‹ n / total › */}
              <div className="fc-tb mb-6">
                <div className="fc-tb-stats">
                  <span>
                    <span className="fc-dot know" />
                    <span>{known}</span> known
                  </span>
                  <span>
                    <span className="fc-dot learning" />
                    <span>{learningCount}</span> learning
                  </span>
                </div>
                <nav ref={jumpRef} className="jump" aria-label="Jump to a card">
                  {order.map((id, i) => {
                    const s = status[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`${i === pos ? "on" : ""} ${s ? "done " + s : ""}`}
                        aria-label={`Card ${i + 1}${s ? ", " + STATUS_NAME[s] : ""}`}
                        aria-current={i === pos ? "step" : undefined}
                        onClick={(e) => {
                          moveTo(i);
                          // Keyboard users keep their place in the row (a mouse click needs no focus ring)
                          if (e.detail === 0) {
                            const el = e.currentTarget;
                            requestAnimationFrame(() => el.focus({ preventScroll: true }));
                          }
                        }}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </nav>
                <div className="fc-tb-step">
                  <button type="button" className="fc-tb-arrow" aria-label="Previous card" disabled={pos === 0} onClick={() => pos > 0 && moveTo(pos - 1)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                  <span className="fc-tb-pos" aria-live="polite">{`${pos + 1} / ${order.length}`}</span>
                  <button type="button" className="fc-tb-arrow" aria-label="Next card" disabled={pos === order.length - 1} onClick={() => pos < order.length - 1 && moveTo(pos + 1)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="fc-stage mb-5">
                <div
                  ref={cardRef}
                  className={`fc-card${flipped ? " flipped" : ""}`}
                  tabIndex={0}
                  role="button"
                  aria-label="Flashcard. Press Space to flip."
                  onClick={(e) => {
                    // The speaker reads the side you are looking at; it does not flip the card
                    if ((e.target as Element).closest(".fc-speak")) {
                      e.preventDefault();
                      speak(flipped ? "back" : "front");
                      return;
                    }
                    flip();
                  }}
                >
                  <div className="fc-face front">
                    <div className="fc-face-top">
                      <span className="fc-label">{defFirst ? D : T}</span>
                      {speakerBtn("front")}
                    </div>
                    <div className="fc-text">
                      <Rich text={front} />
                    </div>
                    <p className="fc-hint">
                      Click or press <kbd>Space</kbd> to flip
                    </p>
                  </div>
                  <div className="fc-face back">
                    <div className="fc-face-top">
                      <span className="fc-label">{defFirst ? T : D}</span>
                      {speakerBtn("back")}
                    </div>
                    <div className="fc-text">
                      <Rich text={back} />
                    </div>
                    <p className="fc-hint">How did you do?</p>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button type="button" className="fc-nav" aria-label="Previous card" disabled={pos === 0} onClick={() => go(-1)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <div className="flex items-center gap-2 sm:gap-3">
                  <button type="button" className="fc-rate learning" onClick={() => rate("learning")}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                      <path d="M3 3v5h5" />
                    </svg>
                    <span>Still learning</span>
                    <kbd className="hidden sm:inline">1</kbd>
                  </button>
                  <button type="button" className="fc-rate know" onClick={() => rate("know")}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>Know it</span>
                    <kbd className="hidden sm:inline">2</kbd>
                  </button>
                </div>
                <button type="button" className="fc-nav" aria-label="Next card" onClick={() => go(1)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              </div>
              <p className="fc-hint mt-4 hidden sm:block">
                <kbd>←</kbd> <kbd>→</kbd> move
                <span className="inline-block w-4" />
                <kbd>Space</kbd> flip
                <span className="inline-block w-4" />
                <kbd>1</kbd> still learning
                <span className="inline-block w-4" />
                <kbd>2</kbd> know it
              </p>
            </div>
          )}

          {/* Done view */}
          {ready && view === "done" && (
            <div>
              <div className="rounded-2xl border border-gray-200 dark:border-surface-container-high bg-white dark:bg-surface-container p-8 text-center">
                <h2 className="mb-1 text-[1.4rem] font-serif font-medium tracking-tight text-brand-dark dark:text-white">{roundLearning === 0 && roundKnow === order.length ? "You know them all" : "Round complete"}</h2>
                <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
                  {`You know ${roundKnow} of ${order.length}.${roundLearning ? ` ${roundLearning} still ${roundLearning === 1 ? "needs" : "need"} practice.` : ""}`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {roundLearning > 0 && (
                    <button type="button" className="fc-btn primary" onClick={() => start(cards.filter((c) => status[c.id] === "learning").map((c) => c.id))}>
                      {"Review the ones I'm still learning"}
                    </button>
                  )}
                  <button type="button" className="fc-btn" onClick={() => start(cards.map((c) => c.id))}>
                    Study all again
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* All cards */}
          {ready && (
            <section className="mt-10">
              <h2 className="mb-3 text-sm font-semibold text-brand-dark dark:text-white">
                All cards <span className="tabular-nums text-xs text-gray-400 ml-1">{cards.length}</span>
              </h2>
              <div className="rounded-xl border border-gray-200 dark:border-surface-container-high bg-white dark:bg-surface-container overflow-hidden">
                {cards.map((c) => {
                  const s = status[c.id];
                  return (
                    <div key={c.id} className="fc-list-item">
                      <div className="font-semibold text-brand-dark dark:text-white">
                        <span className={`fc-dot ${s || ""}`} title={s === "know" ? "Known" : s === "learning" ? "Still learning" : "Not studied yet"} />
                        <Bold text={c.term} />
                      </div>
                      <div className="text-gray-600 dark:text-gray-300">
                        <Bold text={c.def} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
