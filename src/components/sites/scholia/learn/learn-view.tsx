"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CourseRoadmap, LessonPart } from "@/types";
import { homeWithMode, PATHS } from "@/lib/routes";
import { saveRequest } from "@/hooks/use-study-request";
import { partKey, useLesson, type TopicRun } from "@/hooks/use-lesson";
import { useItemId } from "@/hooks/use-item-id";
import { useSpeakers, useStopVoiceOnLeave } from "@/hooks/use-voice";
import { partText } from "@/lib/ai/lesson";
import { ChevronLeftIcon } from "@/components/sites/scholia/icons";
import { useShell } from "@/components/sites/scholia/shell/shell-context";
import { StudyChat } from "@/components/sites/scholia/study-chat/study-chat";
import { CHIP_ICONS, EmptyResult, MetaChip, NEXT_ICONS, NextCard, plain, RanBadge, Speaker } from "@/components/sites/scholia/result/result-parts";
import { LessonSample } from "./samples";
import { LessonPartCard } from "./lesson-part";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";

/** What the course was made from (the request's input type) */
const SRC: Record<string, string> = { text: "From text", document: "From a document", image: "From an image", summary: "From your summary", quiz: "From your quiz", flashcards: "From your flashcards" };

const words = (s: string) => (s.match(/\S+/g) || []).length;
const answered = (a: number | null | undefined) => a !== null && a !== undefined;

/** One part as Markdown, under a heading of the given level */
function partMarkdown(out: string[], h: string, title: string, p: LessonPart) {
  out.push(`${h} ${title}`, "");
  p.blocks.forEach((b) => {
    if (b.kind === "text") out.push(b.text, "");
    else if (b.kind === "define") out.push(`**${b.term}**: ${b.meaning}`, "");
    else if (b.kind === "callout") out.push(`> **${b.tone[0].toUpperCase()}${b.tone.slice(1)}:** ${b.text}`, "");
    else if (b.kind === "formula") out.push(`\`${b.text}\`${b.note ? ` (${b.note})` : ""}`, "");
    else if (b.kind === "code") out.push("```" + (b.language || ""), b.code, "```", "");
    else if (b.kind === "table") out.push(`**${b.title}**`, "", `| ${b.head.join(" | ")} |`, `|${b.head.map(() => " --- |").join("")}`, ...b.rows.map((r) => `| ${r.join(" | ")} |`), "");
    else if (b.kind === "list") out.push(b.text, "", ...b.items.map((s) => `- ${s}`), "");
    else if (b.kind === "steps") out.push(`**Worked example:** ${b.title}`, "", ...b.steps.map((s, n) => `${n + 1}. ${s}`), "");
    else out.push(`*${b.diagram.title}:* ${b.diagram.items.map((x) => x.label + (x.detail ? ` (${x.detail})` : "")).join(" → ")}`, "");
  });
}

/** The course as written so far, as Markdown (Copy) */
function courseMarkdown(roadmap: CourseRoadmap, topics: TopicRun[], terms: [string, string][]) {
  const many = roadmap.topics.length > 1;
  const first = topics[0]?.outline;
  const out = [`# ${many ? roadmap.title : first?.title || roadmap.title}`, ""];
  const hook = many ? roadmap.hook : first?.hook || roadmap.hook;
  if (hook) out.push(`> ${hook}`, "");
  topics.forEach((x, t) => {
    if (many) out.push(`## Topic ${t + 1}: ${roadmap.topics[t].heading}`, "");
    x.parts.forEach((p, i) => p && partMarkdown(out, many ? "###" : "##", `${i + 1}. ${p.heading}`, p));
  });
  if (terms.length) out.push("## Key terms", "", ...terms.map(([t, d]) => `- **${t}**: ${d}`), "");
  out.push("---", "_Made with Scholia_");
  return out.join("\n");
}

const speakText = (heading: string, p: LessonPart) => `${heading}. ${plain(partText(p)).replace(/\[Diagram: [^\]]*\]/g, "")}`;

/** A topic's place on the roadmap: done (every part written and every check answered), started, or not yet */
function topicStatus(x: TopicRun): "done" | "writing" | "started" | "error" | "todo" {
  if (x.phase === "planning" || x.states.includes("writing")) return "writing";
  if (x.phase === "error" || x.states.includes("error")) return "error";
  if (x.outline && x.parts.length && x.parts.every(Boolean) && x.parts.every((p, i) => !p?.check || answered(x.answers[i]))) return "done";
  if (x.answers.some(answered)) return "started";
  return "todo";
}

export function LearnView() {
  const router = useRouter();
  const { mainRef } = useShell();
  // Which course: its link (?id=…), or a new one just asked for on Home
  const { id, reader } = useItemId();
  const lesson = useLesson(id);
  const { phase, roadmap, topics, current, rewriting, partErrors, options } = lesson;
  const language = options.language || "Auto";
  const level = options.level || "All Levels";
  const speakers = useSpeakers(language);
  useStopVoiceOnLeave();
  const [active, setActive] = useState("part-1");
  const [copyLabel, setCopyLabel] = useState("Copy");
  /** The phone roadmap fold-out */
  const [roadOpen, setRoadOpen] = useState(false);

  const many = !!roadmap && roadmap.topics.length > 1;
  const topic: TopicRun | undefined = topics[current];
  const outline = topic?.outline || null;
  const parts = topic?.parts || [];
  const states = topic?.states || [];
  const answers = topic?.answers || [];
  const isLast = !!roadmap && current === roadmap.topics.length - 1;

  useEffect(() => {
    const title = many ? roadmap?.title : outline?.title || roadmap?.title;
    if (title) document.title = `${title} · Learn · Scholia`;
  }, [many, roadmap, outline]);

  const written = parts.filter((p): p is LessonPart => !!p);
  const allWritten = !!outline && written.length === outline.parts.length;
  const minutes = Math.max(1, Math.round(written.reduce((a, p) => a + words(partText(p)), 0) / 200));
  // This topic's checks (the rail's score and the topic's end)
  const checks = parts.map((p, i) => (p?.check ? { i, ok: answers[i] === p.check.answer, done: answered(answers[i]) } : null)).filter((x) => !!x);
  const correct = checks.filter((c) => c.done && c.ok).length;
  // The whole course's checks and terms (the wrap-up)
  const allChecks = topics.flatMap((x, t) => x.parts.map((p, i) => (p?.check ? { t, i, ok: x.answers[i] === p.check.answer, done: answered(x.answers[i]), heading: p.heading } : null)).filter((c) => !!c));
  const allCorrect = allChecks.filter((c) => c.done && c.ok).length;
  const allAnswered = allChecks.filter((c) => c.done).length;
  const missed = allChecks.filter((c) => c.done && !c.ok);
  const terms = useMemo(() => {
    const seen = new Set<string>();
    return topics.flatMap((x) => x.outline?.terms || []).filter(([t]) => (seen.has(t.toLowerCase()) ? false : (seen.add(t.toLowerCase()), true)));
  }, [topics]);
  const everyWhere = [lesson.roadmapWhere, ...topics.flatMap((x) => [x.outlineWhere, ...x.parts.map((p) => p?.where)])].filter(Boolean);
  const anyCloud = everyWhere.includes("cloud");
  const anyDevice = everyWhere.includes("device");
  const where = lesson.roadmapWhere || "device";
  const waiting = topics.some((x) => x.phase === "offline" || x.states.includes("offline"));

  // Highlight the part you're reading in the side list
  const ready = phase === "ready";
  useEffect(() => {
    if (!ready || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (en.isIntersecting) setActive(en.target.id);
        }),
      { root: mainRef.current, rootMargin: "-20% 0px -70% 0px" },
    );
    document.querySelectorAll(".ln-part").forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [ready, mainRef, written.length, current]);

  /** Everything written so far, as text (for the quiz, the deck and the summary) */
  const allText = useMemo(
    () =>
      topics
        .flatMap((x) => x.parts.map((p) => (p ? `${p.heading}\n${plain(partText(p))}` : "")))
        .filter(Boolean)
        .join("\n\n"),
    [topics],
  );

  function open(t: number) {
    speakers.stop();
    setActive("part-1");
    setRoadOpen(false);
    lesson.goTo(t);
    mainRef.current?.scrollTo({ top: 0 });
  }

  function go(to: "quiz" | "flashcards" | "summary") {
    if (!roadmap) return;
    speakers.stop();
    const title = many ? roadmap.title : outline?.title || roadmap.title;
    const base = { inputType: "lesson", options: { language } };
    if (to === "quiz") {
      const focus = missed.length ? `Focus most questions on: ${missed.map((c) => c.heading).join(", ")}.\n\n` : "";
      saveRequest("quiz", { ...base, fresh: true, prompt: `${focus}Quiz me on this ${many ? "course" : "lesson"}, "${title}":\n\n${allText}`, options: { count: "10", difficulty: "Medium", language } });
      router.push(PATHS.quiz);
    } else if (to === "flashcards") {
      if (terms.length >= 3) saveRequest("flashcards", { ...base, fresh: true, title: `${title}: key terms`, cards: terms, options: { count: String(terms.length), difficulty: "Medium", language } });
      else saveRequest("flashcards", { ...base, fresh: true, prompt: allText, options: { count: "10", difficulty: "Medium", language } });
      router.push(PATHS.flashcards);
    } else {
      saveRequest("summary", { ...base, fresh: true, prompt: allText, options: { length: "Medium", format: "Bullet points", language } });
      router.push(PATHS.summary);
    }
  }

  async function copy() {
    if (!roadmap) return;
    try {
      await navigator.clipboard.writeText(courseMarkdown(roadmap, topics, terms));
      setCopyLabel("Copied");
    } catch {
      setCopyLabel("Couldn’t copy");
    }
    setTimeout(() => setCopyLabel("Copy"), 1600);
  }

  const status = (i: number) => {
    if (answered(answers[i]) && parts[i]?.check) return answers[i] === parts[i]?.check?.answer ? "ok" : "miss";
    return states[i];
  };

  /** The roadmap as a list of topics you can open (the rail on wide screens, a fold-out on phones) */
  const roadmapList = (inRail: boolean) =>
    roadmap && (
      <ol className="ln-road">
        {roadmap.topics.map((x, t) => {
          const st = topics[t] ? topicStatus(topics[t]) : "todo";
          const here = t === current;
          return (
            <li key={t}>
              <button type="button" className={`ln-rail-item ln-road-item${here ? " active" : ""}`} aria-current={here ? "step" : undefined} onClick={() => open(t)}>
                <span className={`ln-rail-n${st === "done" ? " ln-st-ok" : st === "writing" ? " ln-st-writing" : st === "error" ? " ln-st-miss" : ""}`}>{st === "done" ? "✓" : t + 1}</span>
                <span className="ln-rail-t">{x.heading}</span>
                {st === "writing" && <span className="ln-rail-s">Writing…</span>}
              </button>
              {inRail && here && outline && outline.parts.length > 1 && (
                <ol className="ln-road-parts">
                  {outline.parts.map((p, i) => {
                    const ps = status(i);
                    return (
                      <li key={i}>
                        <a href={`#part-${i + 1}`} className={`ln-road-part${active === `part-${i + 1}` ? " active" : ""}`} aria-current={active === `part-${i + 1}` ? "true" : undefined}>
                          <span className={`ln-road-dot ln-st-${ps}`} aria-hidden="true" />
                          <span className="min-w-0">{p.heading}</span>
                        </a>
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    );

  const nextTopic = roadmap && !isLast ? roadmap.topics[current + 1] : null;
  const prevTopic = roadmap && current > 0 ? roadmap.topics[current - 1] : null;
  const nextRun = topics[current + 1];
  const nextReady = !!nextRun?.parts[0];

  return (
    <div className="bg-main-wrapper min-h-full flex flex-col">
      {reader}
      <PageMotif />
      <main className="grow w-full relative z-10 py-6 md:py-8">
        <div className="mx-auto w-full max-w-5xl px-4 md:px-8">
          {/* Top bar */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <Link href={homeWithMode("learn")} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-brand-primary dark:hover:text-indigo-300 transition-colors">
              <ChevronLeftIcon width={16} height={16} aria-hidden={undefined} /> New lesson
            </Link>
            <div className={`flex items-center gap-2${ready && roadmap ? "" : " invisible"}`}>
              {roadmap && outline && (
                <StudyChat
                  chatKey={`learn:${roadmap.title}:${current}`}
                  kind="lesson"
                  context={() => ({
                    title: outline.title,
                    intro: outline.hook,
                    simple: outline.hook,
                    chunks: parts
                      .map((p, i) => (p ? { h: outline.parts[i].heading, text: plain(partText(p)) } : null))
                      .filter((x): x is { h: string; text: string } => !!x)
                      .concat(outline.terms.map(([t, d]) => ({ h: "Key terms", text: `${t}: ${d}` }))),
                  })}
                  suggestions={() => ["Give me another example", "What’s the hardest part here?"].concat(outline.terms.length ? [`What does ${outline.terms[0][0]} mean?`] : [])}
                />
              )}
              <button type="button" className="fc-btn" title={`Copy the ${many ? "course" : "lesson"} as Markdown`} onClick={copy}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                  <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                </svg>
                <span className="hidden sm:inline">{copyLabel}</span>
              </button>
            </div>
          </div>

          {(phase === "init" || phase === "planning") && (
            <div className="ln-plan" role="status">
              <p className="ln-part-k">Learn</p>
              <h1 className="ln-title">{phase === "planning" ? "Planning your course…" : " "}</h1>
              {phase === "planning" && <p className="ln-hook">Working out the topics it needs and the order to learn them in. Each topic is written when you reach it.</p>}
              <div className="mt-6 space-y-3">
                <div className="fc-skel h-14" style={{ borderRadius: "12px" }} />
                <div className="fc-skel h-4 w-11/12" />
                <div className="fc-skel h-4 w-4/5" />
              </div>
            </div>
          )}

          {phase === "none" && (
            <>
              <EmptyResult tool="learn" />
              <LessonSample />
            </>
          )}

          {phase === "missing" && <EmptyResult tool="learn" missing />}

          {phase === "offline" && (
            <div className="ln-notice">
              <h1 className="ln-notice-t">You’re offline.</h1>
              <p className="ln-notice-d">The on-device model isn’t ready on this computer, so the course needs a connection. It will be planned as soon as you’re back online.</p>
            </div>
          )}

          {phase === "error" && (
            <div className="ln-notice">
              <h1 className="ln-notice-t">Scholia couldn’t write this course</h1>
              <p className="ln-notice-d">{lesson.error}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="fc-btn primary" onClick={lesson.retry}>
                  Try again
                </button>
                <Link href={homeWithMode("learn")} className="fc-btn">
                  Change the request
                </Link>
              </div>
            </div>
          )}

          {ready && roadmap && topic && (
            <>
              {/* Header: the course (or, for a course of one topic, the lesson) */}
              <header className="ln-header">
                <p className="ln-part-k">
                  {many ? "Course" : `Lesson${written.length ? ` · ${minutes} min read` : ""}`}
                </p>
                <h1 className="ln-title">{many ? roadmap.title : outline?.title || roadmap.title}</h1>
                {(many ? roadmap.hook : outline?.hook || roadmap.hook) && <p className="ln-hook">{many ? roadmap.hook : outline?.hook || roadmap.hook}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <RanBadge
                    where={anyDevice ? "device" : anyCloud ? "cloud" : where}
                    title={`Where this ${many ? "course" : "lesson"} was written`}
                    device={anyCloud && anyDevice ? "Written on-device and in the cloud" : "Written on-device"}
                    cloud="Written in the cloud"
                    seconds={lesson.seconds && !anyDevice ? lesson.seconds : undefined}
                  />
                  <MetaChip icon={CHIP_ICONS.book}>{many ? `${roadmap.topics.length} topics` : `${outline?.parts.length || 0} parts`}</MetaChip>
                  <MetaChip icon={CHIP_ICONS.level}>{level}</MetaChip>
                  {language !== "Auto" && <MetaChip icon={CHIP_ICONS.language}>{language}</MetaChip>}
                  {SRC[lesson.source] && <MetaChip icon={CHIP_ICONS.source}>{SRC[lesson.source]}</MetaChip>}
                  {lesson.offline && (
                    <span className="ln-offline" role="status">
                      Offline{waiting ? " · waiting" : ""}
                    </span>
                  )}
                </div>
                {lesson.routeNote && <p className="ln-route-note">{lesson.routeNote}</p>}
              </header>

              <div className="ln-layout">
                {/* The roadmap (or the lesson's parts) and progress */}
                <nav className="ln-rail" aria-label={many ? "Course topics" : "Lesson parts"}>
                  <p className="ln-rail-k">{many ? "Topics" : "Parts"}</p>
                  {many ? (
                    roadmapList(true)
                  ) : (
                    <ol>
                      {outline?.parts.map((p, i) => {
                        const st = status(i);
                        return (
                          <li key={i}>
                            <a href={`#part-${i + 1}`} className={`ln-rail-item${active === `part-${i + 1}` ? " active" : ""}`} aria-current={active === `part-${i + 1}` ? "true" : undefined}>
                              <span className={`ln-rail-n ln-st-${st}`}>{st === "ok" ? "✓" : i + 1}</span>
                              <span className="ln-rail-t">{p.heading}</span>
                              {st === "writing" && <span className="ln-rail-s">Writing…</span>}
                              {st === "offline" && <span className="ln-rail-s">Waiting</span>}
                            </a>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  {(many ? allChecks : checks).length > 0 && (
                    <div className="ln-rail-score">
                      <div className="sm-stat">
                        <span>Checks</span>
                        <b>{many ? `${allCorrect} / ${allChecks.length}` : `${correct} / ${checks.length}`}</b>
                      </div>
                      <div className="sm-meter" aria-hidden="true">
                        <span style={{ width: `${many ? (allChecks.length ? (allCorrect / allChecks.length) * 100 : 0) : checks.length ? (correct / checks.length) * 100 : 0}%` }} />
                      </div>
                    </div>
                  )}
                </nav>

                <div className="min-w-0">
                  {/* The topic you're on */}
                  {many && (
                    <div className="ln-topic">
                      <div className="ln-topic-row">
                        <p className="ln-part-k">
                          Topic {current + 1} of {roadmap.topics.length}
                        </p>
                        <details className="ln-road-m" open={roadOpen} onToggle={(e) => setRoadOpen(e.currentTarget.open)}>
                          <summary>All topics</summary>
                          {roadmapList(false)}
                        </details>
                      </div>
                      <h2 className="ln-topic-h">{roadmap.topics[current].heading}</h2>
                      {/* The topic's "why this matters" line, once the topic is planned (its goal is for the AI, not the reader) */}
                      {outline?.hook && <p className="ln-part-goal">{outline.hook}</p>}
                    </div>
                  )}

                  {(topic.phase === "idle" || topic.phase === "planning") && (
                    <div className="ln-part" role="status" aria-busy="true">
                      <p className="ln-writing">Planning this topic…</p>
                      <div className="space-y-3">
                        <div className="fc-skel h-6 w-2/3" />
                        <div className="fc-skel h-4 w-11/12" />
                        <div className="fc-skel h-4 w-4/5" />
                      </div>
                    </div>
                  )}

                  {topic.phase === "offline" && (
                    <div className="ln-wait">
                      <span className="ln-wait-dot" aria-hidden="true" />
                      You’re offline and the on-device model isn’t ready, so this topic will be written when the connection is back.
                    </div>
                  )}

                  {topic.phase === "error" && (
                    <div className="ln-notice">
                      <h2 className="ln-notice-t">Scholia couldn’t plan this topic</h2>
                      <p className="ln-notice-d">{topic.error}</p>
                      <button type="button" className="fc-btn primary" onClick={lesson.retry}>
                        Try again
                      </button>
                    </div>
                  )}

                  {outline?.parts.map((p, i) => (
                    <LessonPartCard
                      key={`${current}-${i}`}
                      index={i}
                      heading={parts[i]?.heading || p.heading}
                      part={parts[i]}
                      state={states[i]}
                      picked={answers[i] ?? null}
                      rewriting={rewriting[partKey(current, i)]}
                      error={partErrors[partKey(current, i)] || (states[i] === "error" ? topic.error : "")}
                      canSpeak={speakers.show}
                      speaking={speakers.on(`part-${current}-${i}`)}
                      onSpeak={() => {
                        const part = parts[i];
                        if (part) speakers.toggle(`part-${current}-${i}`, speakText(p.heading, part));
                      }}
                      onPick={(o) => lesson.answer(i, o)}
                      onRewrite={(how) => void lesson.rewrite(i, how)}
                      onRetry={lesson.retry}
                    />
                  ))}

                  {/* The end of a topic: how it went, then the next one */}
                  {allWritten && nextTopic && (
                    <section id="wrap-up" className="ln-part ln-wrap">
                      <p className="ln-part-k">End of topic {current + 1}</p>
                      <h2 className="ln-part-h">
                        {checks.length && checks.every((c) => c.done) ? (correct === checks.length ? "Every check right." : `${correct} of ${checks.length} checks right`) : "You’ve reached the end of this topic"}
                      </h2>
                      {checks.some((c) => c.done && !c.ok) && (
                        <p className="ln-part-goal">
                          Worth another look:{" "}
                          {checks
                            .filter((c) => c.done && !c.ok)
                            .map((c, k) => (
                              <span key={c.i}>
                                {k > 0 && ", "}
                                <a href={`#part-${c.i + 1}`} className="ln-link">
                                  {outline.parts[c.i].heading}
                                </a>
                              </span>
                            ))}
                        </p>
                      )}
                    </section>
                  )}

                  {/* The end of the course (or of a one-topic lesson) */}
                  {allWritten && !nextTopic && (
                    <section id="wrap-up" className="ln-part ln-wrap">
                      <p className="ln-part-k">Wrap-up</p>
                      <h2 className="ln-part-h">
                        {allAnswered === allChecks.length && allChecks.length
                          ? allCorrect === allChecks.length
                            ? "Every check right. Nicely done."
                            : `${allCorrect} of ${allChecks.length} checks right`
                          : many
                            ? "You’ve reached the end of the course"
                            : "You’ve reached the end"}
                      </h2>
                      {missed.length > 0 && (
                        <p className="ln-part-goal">
                          Worth another look:{" "}
                          {missed.map((c, k) => (
                            <span key={`${c.t}-${c.i}`}>
                              {k > 0 && ", "}
                              {c.t === current ? (
                                <a href={`#part-${c.i + 1}`} className="ln-link">
                                  {c.heading}
                                </a>
                              ) : (
                                <button type="button" className="ln-link" onClick={() => open(c.t)}>
                                  {c.heading}
                                </button>
                              )}
                            </span>
                          ))}
                        </p>
                      )}
                      {terms.length > 0 && (
                        <div className="mt-6">
                          <div className="sm-k-row mb-2">
                            <p className="ln-steps-k">Key terms</p>
                            {speakers.show && <Speaker className="sm-speak" on={speakers.on("terms")} label="Read the key terms aloud" onClick={() => speakers.toggle("terms", terms.map(([t, d]) => `${t}. ${d}`).join(" "))} />}
                          </div>
                          <dl className="ln-terms">
                            {terms.map(([t, d]) => (
                              <div key={t} className="ln-term">
                                <dt>{t}</dt>
                                <dd>{d}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}
                      <h3 className="mt-8 mb-3 text-sm font-semibold text-brand-dark dark:text-white">Keep learning</h3>
                      <div className="grid gap-4 sm-next-3">
                        <NextCard
                          k="Test yourself"
                          t="Quiz"
                          d={missed.length ? "10 questions, mostly on the parts you missed." : `10 questions on ${roadmap.topic}.`}
                          icon={NEXT_ICONS.quiz}
                          onClick={() => go("quiz")}
                        />
                        <NextCard k="Revise" t="Flashcards" d={terms.length >= 3 ? `${terms.length} cards from the key terms.` : `A deck from this ${many ? "course" : "lesson"}.`} icon={NEXT_ICONS.flashcards} onClick={() => go("flashcards")} />
                        <NextCard k="Review" t="Summary" d={`The key points of this ${many ? "course" : "lesson"} on one page.`} icon={NEXT_ICONS.learn} onClick={() => go("summary")} />
                      </div>
                    </section>
                  )}

                  {/* Previous / next topic */}
                  {many && (
                    <nav className="ln-tnav" aria-label="Move between topics">
                      {prevTopic ? (
                        <button type="button" className="ln-tnav-btn" onClick={() => open(current - 1)}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="m15 18-6-6 6-6" />
                          </svg>
                          <span className="ln-tnav-txt">
                            <span className="ln-tnav-k">Previous topic</span>
                            <span className="ln-tnav-t">{prevTopic.heading}</span>
                          </span>
                        </button>
                      ) : (
                        <span />
                      )}
                      {nextTopic ? (
                        <button type="button" className="ln-tnav-btn next" onClick={() => open(current + 1)}>
                          <span className="ln-tnav-txt">
                            <span className="ln-tnav-k">
                              Next topic · {nextReady ? "ready" : nextRun?.phase === "planning" || nextRun?.states.includes("writing") ? "being written" : "written when you open it"}
                            </span>
                            <span className="ln-tnav-t">{nextTopic.heading}</span>
                          </span>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="m9 18 6-6-6-6" />
                          </svg>
                        </button>
                      ) : (
                        <span />
                      )}
                    </nav>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
