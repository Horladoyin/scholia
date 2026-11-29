"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { homeWithMode, PATHS } from "@/lib/routes";
import { readString, writeString } from "@/lib/storage";
import { saveRequest, useStudyRequest, type StudyRequest } from "@/hooks/use-study-request";
import { quizGenerator } from "@/lib/ai/study";
import { useItemId } from "@/hooks/use-item-id";
import { useSpeakers, useStopVoiceOnLeave } from "@/hooks/use-voice";
import { ChevronLeftIcon, ChipIcon, CloudIcon } from "@/components/sites/scholia/icons";
import { useShell } from "@/components/sites/scholia/shell/shell-context";
import { StudyChat } from "@/components/sites/scholia/study-chat/study-chat";
import { CHIP_ICONS, EmptyResult, MetaChip, NEXT_ICONS, RanBadge, Speaker, Bold, plain } from "@/components/sites/scholia/result/result-parts";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";
import { Rich } from "@/components/sites/scholia/rich/rich-text";

const LETTERS = ["A", "B", "C", "D"];
const SRC: Record<string, string> = { text: "From text", document: "From a document", image: "From an image", guide: "From your study guide" };
const MODE_KEY = "scholia.quiz.check";
const ARC = 326.73;

type Mode = "now" | "later";
type View = "question" | "results";
type Scope = "missed" | "all";
interface Answer {
  picked: number | null;
  checked: boolean;
}

// The questions the AI wrote for this request, or ones handed over ready-made (e.g. from flashcards)
function pickQuiz(req: StudyRequest) {
  if (!Array.isArray(req.questions) || !req.questions.length) return null;
  return { quiz: { title: req.title || "Your quiz", topic: req.topic || "this topic", tags: req.tags || req.questions.map(() => "General"), questions: req.questions } };
}

const Mark = ({ ok }: { ok: boolean }) =>
  ok ? (
    <svg className="qz-mark ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ) : (
    <svg className="qz-mark no" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );

export function QuizView() {
  const router = useRouter();
  const { mainRef } = useShell();
  // Which one: its link (?id=…), or a new one just asked for on Home
  const { id, reader } = useItemId();
  const { req, phase, missing } = useStudyRequest("quiz", quizGenerator, id);
  const picked = useMemo(() => (req ? pickQuiz(req) : null), [req]);
  const opts = { count: "10", difficulty: "Medium", language: "Auto", ...(req?.options || {}) };
  const where = req?.route === "cloud" ? "cloud" : "device";
  const speakers = useSpeakers(opts.language);
  useStopVoiceOnLeave();

  const all = useMemo(
    () =>
      picked
        ? picked.quiz.questions.slice(0, parseInt(opts.count, 10) || 10).map(([q, options, answer, why], id) => ({ id, q, options, answer, why, tag: picked.quiz.tags[id] }))
        : [],
    [picked, opts.count],
  );
  const quiz = picked?.quiz;

  const [answers, setAnswers] = useState<Answer[]>([]);
  const [order, setOrder] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [mode, setModeState] = useState<Mode>("now");
  const [view, setView] = useState<View>("question");
  const [explain, setExplain] = useState<"none" | "thinking" | "done">("none");
  const [scope, setScope] = useState<Scope>("missed");
  const [round, setRound] = useState(0);
  const [arc, setArc] = useState(ARC);
  const jumpRef = useRef<HTMLElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const explainRef = useRef<HTMLDivElement>(null);

  // Check now: each answer is marked as soon as you pick it. Check later: answers stay open until you submit.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModeState(readString(MODE_KEY) === "later" ? "later" : "now");
  }, []);
  function setMode(m: Mode) {
    setModeState(m);
    writeString(MODE_KEY, m);
    // Switching to "Check now" marks everything already answered
    if (m === "now") setAnswers((a) => a.map((x, id) => (order.includes(id) && x.picked !== null ? { ...x, checked: true } : x)));
  }

  function start(ids: number[]) {
    speakers.stop();
    setOrder(ids);
    setPos(0);
    setExplain("none");
    setAnswers(all.map((_, id) => (ids.includes(id) || !answers[id] ? { picked: null, checked: false } : answers[id])));
    setRound((r) => r + 1); // a new round: old chat answers about the last round no longer apply
    setView("question");
  }

  useEffect(() => {
    if (phase !== "ready" || !all.length) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrder(all.map((x) => x.id));
    setAnswers(all.map(() => ({ picked: null, checked: false })));
    setPos(0);
    setView("question");
  }, [phase, all]);

  useEffect(() => {
    if (quiz) document.title = `${quiz.title} · Quiz · Scholia`;
  }, [quiz]);

  const item = all[order[pos]];
  const ans = item ? answers[item.id] || { picked: null, checked: false } : null;
  const inRound = order.map((id) => ({ ...all[id], ...(answers[id] || { picked: null, checked: false }) }));

  // The next unanswered question after this one (wrapping round), or -1 when all are answered
  function nextOpen(list = answers) {
    for (let k = 1; k <= order.length; k++) {
      const i = (pos + k) % order.length;
      if (list[order[i]]?.picked === null) return i;
    }
    return -1;
  }

  function goTo(i: number) {
    speakers.stop();
    setPos(i);
    setExplain("none");
  }

  function answer(i: number) {
    if (!item || !ans || ans.checked) return;
    setAnswers((a) => a.map((x, id) => (id === item.id ? { picked: i, checked: mode === "now" } : x)));
    requestAnimationFrame(() => {
      nextRef.current?.focus({ preventScroll: true });
      feedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  // "Explain my mistake": a short task, so it runs on-device when it can
  function explainMistake() {
    setExplain("thinking");
    setTimeout(
      () => {
        setExplain("done");
        requestAnimationFrame(() => explainRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
      },
      where === "cloud" ? 900 : 500,
    );
  }

  function finish(list: Answer[]) {
    speakers.stop();
    setAnswers(list);
    const right = order.filter((id) => list[id].picked === all[id].answer).length;
    const missed = order.length - right;
    setScope(missed ? "missed" : "all");
    setArc(ARC);
    requestAnimationFrame(() => requestAnimationFrame(() => setArc(ARC * (1 - right / order.length))));
    setView("results");
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function next() {
    if (!ans || ans.picked === null) return;
    // Skip questions already answered via the number row; results once every one is done
    const n = nextOpen();
    if (n === -1) return finish(answers.map((x, id) => (order.includes(id) ? { ...x, checked: true } : x))); // submit: mark every answer
    goTo(n);
  }

  // Keyboard: 1–4 or A–D answer, S reads the question, Enter goes on
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyRef.current = (e) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (phase !== "ready" || view !== "question" || !item || !ans || t.closest("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const idx = ["1", "2", "3", "4"].indexOf(k) >= 0 ? +k - 1 : ["a", "b", "c", "d"].indexOf(k);
      if (idx >= 0 && !ans.checked) {
        e.preventDefault();
        answer(idx);
      } else if (k === "s" && !t.closest("button, a")) {
        e.preventDefault();
        speakers.toggle("q", plain(item.q));
      } else if (e.key === "Enter" && ans.picked !== null && !t.closest("button, a")) {
        e.preventDefault();
        next();
      }
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  // Keep the current question's number in view when the row scrolls
  useEffect(() => {
    const row = jumpRef.current;
    const b = row?.children[pos] as HTMLElement | undefined;
    if (row && b && (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = b.offsetLeft - row.clientWidth / 2;
  }, [pos, order]);

  // ---------- Results ----------
  const right = inRound.filter((x) => x.picked === x.answer).length;
  const missedList = inRound.filter((x) => x.picked !== x.answer);
  const pct = inRound.length ? Math.round((right / inRound.length) * 100) : 0;
  const groups: Record<string, typeof inRound> = {};
  inRound.forEach((x) => (groups[x.tag] = groups[x.tag] || []).push(x));
  const strong: string[] = [];
  const weak: string[] = [];
  Object.entries(groups).forEach(([tag, items]) => (items.every((x) => x.picked === x.answer) ? strong : weak).push(tag));
  const topics = (n: number) => `${n} topic${n === 1 ? "" : "s"}`;
  const scoped = scope === "missed" ? missedList : inRound;

  function toFlashcards() {
    if (!quiz || !req) return;
    const cards = scoped.map((x): [string, string] => [x.q, `${x.options[x.answer]}. ${x.why}`]);
    saveRequest("flashcards", {
      fresh: true,
      title: `${quiz.title}${scope === "missed" ? ": questions I missed" : ""}`,
      cards,
      inputType: "quiz",
      options: { count: String(cards.length), difficulty: opts.difficulty, language: opts.language },
      route: req.route,
      reason: req.reason || "",
    });
    router.push(PATHS.flashcards);
  }
  // A study guide on the quiz's topic, or on what was missed (written like any other: on the device when it can)
  function toGuide() {
    if (!quiz || !req) return;
    const tags = [...new Set(scoped.map((x) => x.tag))];
    const prompt =
      scope === "missed"
        ? `${quiz.topic}, focusing on: ${tags.join(", ")}.\n\nQuestions I missed:\n${scoped.map((x) => `- ${x.q} (answer: ${x.options[x.answer]})`).join("\n")}`
        : `${quiz.topic}, covering: ${tags.join(", ")}.`;
    saveRequest("guide", {
      fresh: true,
      prompt,
      inputType: "quiz",
      options: { level: "All Levels", language: opts.language },
      route: req.route,
      ...(req.ai ? { ai: req.ai } : {}),
      reason: "",
    });
    router.push(PATHS.guide);
  }

  // ---------- Ask: questions about your results. Hidden while answering, so it can't be used to cheat ----------
  const missedNow = () => inRound.filter((x) => x.picked !== null && x.picked !== x.answer);

  const ready = phase === "ready" && !!item && !!ans;
  const answered = inRound.filter((x) => x.picked !== null).length;
  const allDone = ready && nextOpen() === -1;
  const nextLabel = !allDone ? "Next question" : inRound.some((x) => !x.checked) ? "Submit answers" : "See results";
  const why = quiz ? req?.reason || "" : "";
  const ExplainIcon = where === "cloud" ? CloudIcon : ChipIcon;
  const isRight = ans?.picked === item?.answer;

  return (
    <div className="bg-main-wrapper min-h-full flex flex-col">
      {reader}
      <PageMotif />
      <main className="grow w-full relative z-10 py-6 md:py-8">
        <div className="mx-auto w-full max-w-5xl px-4 md:px-8">
          {/* Top bar */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <Link
              href={homeWithMode("quiz")}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-brand-primary dark:hover:text-indigo-300 transition-colors"
            >
              <ChevronLeftIcon width={16} height={16} aria-hidden={undefined} /> New quiz{" "}
            </Link>
            <div className={`flex items-center gap-2${ready ? "" : " invisible"}`}>
              {quiz && (
                <StudyChat
                  chatKey={`quiz:${quiz.title}`}
                  kind="quiz"
                  visible={ready && view === "results"}
                  resetSignal={round}
                  context={() => ({
                    title: quiz.title,
                    intro: `You scored ${right} of ${inRound.length} on ${quiz.title}.`,
                    chunks: inRound.map((x) => ({
                      h: x.tag,
                      text: plain(`${x.q} ${x.picked === null ? "Not answered." : `You picked “${x.options[x.picked]}”${x.picked === x.answer ? " (right)" : " (wrong)"}.`} The answer is “${x.options[x.answer]}”. ${x.why}`),
                    })),
                    examples: [],
                  })}
                  suggestions={() =>
                    missedNow().length
                      ? ["Why did I miss these?", "What should I study next?", "Explain the first one I missed"]
                      : ["Why are these answers right?", "What should I study next?", "Make it harder next time?"]
                  }
                />
              )}
              <div className="qz-mode" role="radiogroup" aria-label="When to check answers">
                <button type="button" role="radio" aria-checked={mode === "now"} title="See if you're right after each question" onClick={() => mode !== "now" && setMode("now")}>
                  Check now
                </button>
                <button type="button" role="radio" aria-checked={mode === "later"} title="Answer everything, then submit to see your score" onClick={() => mode !== "later" && setMode("later")}>
                  Check later
                </button>
              </div>
              <button type="button" className="fc-btn" title="Start over" onClick={() => start(all.map((x) => x.id))}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
                <span className="hidden sm:inline">Restart</span>
              </button>
            </div>
          </div>

          {/* Quiz header */}
          <div className="mb-6">
            <h1 className="mb-3 text-[1.75rem] md:text-[2.1rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">{quiz ? quiz.title : "Quiz"}</h1>
            <div className="flex flex-wrap items-center gap-2">
              {req && quiz && (
                <>
                  <RanBadge where={where} title="Where this quiz was made" device="Made on-device" cloud="Made in the cloud" seconds={req.seconds} />
                  <MetaChip icon={CHIP_ICONS.questions}>{`${all.length} questions`}</MetaChip>
                  <MetaChip icon={CHIP_ICONS.level}>{opts.difficulty}</MetaChip>
                  {opts.language !== "Auto" && <MetaChip icon={CHIP_ICONS.language}>{opts.language}</MetaChip>}
                  {req.inputType && SRC[req.inputType] && <MetaChip icon={CHIP_ICONS.source}>{SRC[req.inputType]}</MetaChip>}
                </>
              )}
            </div>
            {why && <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{why}</p>}
          </div>

          {/* Loading (while the quiz is being made) */}
          {phase === "loading" && (
            <div>
              <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{req ? `Writing ${req.options?.count ? `${req.options.count} questions` : "your questions"} ${where === "cloud" ? "in the cloud" : "on your device"}…` : "Opening from your library…"}</p>
              <div className="fc-skel mb-6" style={{ height: "52px", borderRadius: "14px" }} />
              <div className="fc-skel h-7 w-3/4 mb-5" />
              <div className="space-y-3">
                <div className="fc-skel h-12" />
                <div className="fc-skel h-12" />
                <div className="fc-skel h-12" />
                <div className="fc-skel h-12" />
              </div>
            </div>
          )}

          {/* Nothing written: opened directly, or the AI couldn't write it */}
          {phase === "ready" && !quiz && <EmptyResult tool="quiz" error={req?.error} missing={missing} />}

          {/* Question view */}
          {ready && view === "question" && item && ans && (
            <div>
              {/* Study toolbar: counts | jump to any question (solid blue = done, ring = current) | ‹ n / total › */}
              <div className="fc-tb mb-6">
                <div className="fc-tb-stats">
                  {/* In "Check later" right/wrong would give the answers away, so show progress instead */}
                  <span className={mode === "later" ? "hidden" : undefined}>
                    <span className="fc-dot know" />
                    <span>{inRound.filter((x) => x.checked && x.picked === x.answer).length}</span> right
                  </span>
                  <span className={mode === "later" ? "hidden" : undefined}>
                    <span className="fc-dot" style={{ background: "#EF4444" }} />
                    <span>{inRound.filter((x) => x.checked && x.picked !== x.answer).length}</span> wrong
                  </span>
                  <span className={mode === "later" ? undefined : "hidden"}>
                    <span>{answered}</span> of <span>{order.length}</span> answered
                  </span>
                </div>
                <nav ref={jumpRef} className="jump" aria-label="Jump to a question">
                  {inRound.map((x, i) => {
                    const s = x.picked === null ? "" : !x.checked ? "done" : x.picked === x.answer ? "right" : "wrong";
                    const said = { "": "not answered", done: "answered", right: "right", wrong: "wrong" }[s];
                    return (
                      <button
                        key={x.id}
                        type="button"
                        className={`${i === pos ? "on" : ""} ${s ? "done" : ""} ${s === "right" || s === "wrong" ? s : ""}`}
                        aria-label={`Question ${i + 1}, ${said}`}
                        aria-current={i === pos ? "step" : undefined}
                        onClick={(e) => {
                          goTo(i);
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
                  <button type="button" className="fc-tb-arrow" aria-label="Previous question" disabled={pos === 0} onClick={() => pos > 0 && goTo(pos - 1)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                  <span className="fc-tb-pos" aria-live="polite">{`${pos + 1} / ${order.length}`}</span>
                  <button type="button" className="fc-tb-arrow" aria-label="Next question" disabled={pos === order.length - 1} onClick={() => pos < order.length - 1 && goTo(pos + 1)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="qz-card">
                <div className="qz-q-row mb-5">
                  <Rich className="qz-q" text={item.q} />
                  {speakers.show && <Speaker className="qz-speak" on={speakers.on("q")} label="Read the question aloud" onClick={() => speakers.toggle("q", plain(item.q))} />}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {item.options.map((o, i) => {
                    // Checked: right / wrong / dimmed. Check later: only your pick is highlighted.
                    const cls = ans.checked ? (i === item.answer ? " correct" : i === ans.picked ? " wrong" : " dim") : ans.picked === i ? " picked" : "";
                    return (
                      <div key={i} className="qz-opt-wrap">
                        <button type="button" className={`qz-opt${cls}`} disabled={ans.checked} aria-pressed={!ans.checked && ans.picked !== null ? ans.picked === i : undefined} onClick={() => answer(i)}>
                          <span className="qz-key">{LETTERS[i]}</span>
                          <span>
                            <Bold text={o} />
                          </span>
                          <Mark ok />
                          <Mark ok={false} />
                        </button>
                        {speakers.show && (
                          <Speaker className="qz-speak" on={speakers.on(String(i))} label={`Read answer ${LETTERS[i]} aloud`} onClick={() => speakers.toggle(String(i), `${LETTERS[i]}. ${plain(o)}`)} />
                        )}
                      </div>
                    );
                  })}
                </div>
                {ans.picked !== null && (
                  <div ref={feedbackRef} className="mt-5 space-y-3">
                    {ans.checked ? (
                      <div className={`qz-feedback ${isRight ? "ok" : "no"}`}>
                        {isRight ? (
                          <>
                            <b>Correct.</b> <Bold text={item.why} />
                          </>
                        ) : (
                          <>
                            <b>Not quite.</b> The answer is{" "}
                            <b>
                              {LETTERS[item.answer]}. <Bold text={item.options[item.answer]} />
                            </b>
                            .
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="hidden" />
                    )}
                    {explain !== "none" && ans.checked && !isRight && (
                      <div ref={explainRef} className="qz-explain">
                        <span className="qz-explain-tag mb-1.5">
                          <ExplainIcon aria-hidden={undefined} />
                          {where === "cloud" ? "Explained in the cloud" : "Explained on-device"}
                        </span>
                        <p>
                          {explain === "done" ? (
                            <>
                              You picked “<Bold text={item.options[ans.picked]} />”, but the answer is “<Bold text={item.options[item.answer]} />”. <Bold text={item.why} />
                            </>
                          ) : (
                            "Thinking…"
                          )}
                        </p>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button type="button" className={`fc-btn${ans.checked && !isRight && explain === "none" ? "" : " hidden"}`} onClick={explainMistake}>
                        {NEXT_ICONS.learn} Explain my mistake{" "}
                      </button>
                      <button ref={nextRef} type="button" className="fc-btn primary ml-auto" onClick={next}>
                        <span>{nextLabel}</span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <p className="fc-hint mt-4 hidden sm:block">
                <kbd>1</kbd>–<kbd>4</kbd> or <kbd>A</kbd>–<kbd>D</kbd> answer
                <span className="inline-block w-4" />
                <kbd>Enter</kbd> next
              </p>
            </div>
          )}

          {/* Results view */}
          {ready && view === "results" && quiz && (
            <div>
              <div className="qz-card flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
                <div className="qz-score shrink-0">
                  <svg viewBox="0 0 120 120">
                    <circle className="track" cx="60" cy="60" r="52" fill="none" strokeWidth="10" />
                    <circle className="val" cx="60" cy="60" r="52" fill="none" strokeWidth="10" strokeDasharray={ARC} style={{ strokeDashoffset: arc }} />
                  </svg>
                  <div className="qz-score-num">
                    <span className="text-3xl font-bold text-brand-dark dark:text-white">{`${pct}%`}</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{`${right} of ${inRound.length}`}</span>
                  </div>
                </div>
                <div className="text-center sm:text-left">
                  <h2 className="mb-1 text-[1.4rem] font-serif font-medium tracking-tight text-brand-dark dark:text-white">{pct === 100 ? "Perfect score" : pct >= 70 ? "Nice work" : "Keep practising"}</h2>
                  <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
                    {missedList.length ? `You got ${right} right and missed ${missedList.length}. Review your answers below, or retry just the ones you missed.` : "You got every question right."}
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    {missedList.length > 0 && (
                      <button type="button" className="fc-btn primary" onClick={() => start(order.filter((id) => answers[id].picked !== all[id].answer))}>
                        Retry the ones I missed
                      </button>
                    )}
                    <button type="button" className="fc-btn" onClick={() => start(all.map((x) => x.id))}>
                      Retake the whole quiz
                    </button>
                  </div>
                </div>
              </div>
              {/* Strengths / focus areas (compact, same shape as Keep learning) */}
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="qz-next-card qz-static">
                  <span className="qz-next-ic ok">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
                      <path d="m9 12 2 2 4-4" />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <span className="qz-next-k">Strengths</span>
                    <span className="qz-next-t">{strong.length ? `${topics(strong.length)} you’ve got` : "Nothing solid yet"}</span>
                    <span className="qz-next-d">{strong.length ? strong.join(", ") : "Review the focus areas, then try again."}</span>
                  </span>
                </div>
                <div className="qz-next-card qz-static">
                  <span className="qz-next-ic no">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <circle cx="12" cy="12" r="6" />
                      <circle cx="12" cy="12" r="2" />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <span className="qz-next-k">Focus areas</span>
                    <span className="qz-next-t">{weak.length ? `${topics(weak.length)} to review` : "Nothing to review"}</span>
                    <span className="qz-next-d">{weak.length ? weak.join(", ") : "You got every topic right."}</span>
                  </span>
                </div>
              </div>
              {/* Keep learning: turn this quiz into flashcards or a study guide */}
              <section className="mt-8">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-brand-dark dark:text-white">Keep learning</h2>
                  <div className="qz-scope" role="radiogroup" aria-label="Use which questions">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={scope === "missed"}
                      className={scope === "missed" ? "active" : undefined}
                      disabled={missedList.length === 0}
                      onClick={() => setScope("missed")}
                    >
                      Questions I missed <span className="opacity-70">{`(${missedList.length})`}</span>
                    </button>
                    <button type="button" role="radio" aria-checked={scope === "all"} className={scope === "all" ? "active" : undefined} onClick={() => setScope("all")}>
                      Whole quiz <span className="opacity-70">{`(${inRound.length})`}</span>
                    </button>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <button type="button" className="qz-next-card" onClick={toFlashcards}>
                    <span className="qz-next-ic">{NEXT_ICONS.flashcards}</span>
                    <span className="min-w-0">
                      <span className="qz-next-k">Revise</span>
                      <span className="qz-next-t">Flashcards</span>
                      <span className="qz-next-d">
                        {scope === "missed"
                          ? `Make ${scoped.length} flashcard${scoped.length === 1 ? "" : "s"} from the questions you missed. Good for quick review.`
                          : `Make ${scoped.length} flashcards from the whole quiz. Good for quick review and mastering key concepts.`}
                      </span>
                    </span>
                    <svg className="qz-next-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                  <button type="button" className="qz-next-card" onClick={toGuide}>
                    <span className="qz-next-ic">{NEXT_ICONS.learn}</span>
                    <span className="min-w-0">
                      <span className="qz-next-k">Review</span>
                      <span className="qz-next-t">Study guide</span>
                      <span className="qz-next-d">
                        {scope === "missed" ? "A one-page study guide on what you missed." : `A one-page study guide on ${quiz.topic}.`}
                      </span>
                    </span>
                    <svg className="qz-next-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                </div>
              </section>
              <section className="mt-8">
                <h2 className="mb-3 text-sm font-semibold text-brand-dark dark:text-white">Your answers</h2>
                <div className="rounded-xl border border-gray-200 dark:border-surface-container-high bg-white dark:bg-surface-container overflow-hidden">
                  {inRound.map((x, n) => {
                    const ok = x.picked === x.answer;
                    return (
                      <div key={x.id} className="qz-review">
                        <div className="mb-1.5 flex items-start justify-between gap-3">
                          <Rich className="min-w-0 font-semibold text-brand-dark dark:text-white" text={`${n + 1}. ${x.q}`} />
                          <span className={`qz-pill ${ok ? "ok" : "no"} shrink-0`}>{ok ? "Right" : "Missed"}</span>
                        </div>
                        {!ok && x.picked !== null && <p className="text-red-600 dark:text-red-300">
                            Your answer: <Bold text={x.options[x.picked]} />
                          </p>}
                        <p className="text-emerald-700 dark:text-emerald-300">
                          Answer: <Bold text={x.options[x.answer]} />
                        </p>
                        <p className="mt-1 text-gray-500 dark:text-gray-400">
                          <Bold text={x.why} />
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
