"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { homeWithMode, PATHS } from "@/lib/routes";
import { saveRequest, useStudyRequest, type StudyRequest } from "@/hooks/use-study-request";
import { guideGenerator } from "@/lib/ai/study";
import { useItemId } from "@/hooks/use-item-id";
import { useAiStatus } from "@/hooks/use-ai-status";
import { useSpeakers, useStopVoiceOnLeave } from "@/hooks/use-voice";
import { ChevronDownIcon, ChevronLeftIcon, CloudIcon } from "@/components/sites/scholia/icons";
import { StudyChat } from "@/components/sites/scholia/study-chat/study-chat";
import { Bold, CHIP_ICONS, EmptyResult, MetaChip, NEXT_ICONS, NextCard, plain, RanBadge, Speaker } from "@/components/sites/scholia/result/result-parts";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";
import { Inline, TableBlock, TeXBlock } from "@/components/sites/scholia/rich/rich-text";
import type { GuideData } from "@/types";

const SRC: Record<string, string> = { text: "From text", document: "From a document", image: "From an image" };

/** The original text in sentences, so the chat can quote it */
const sentences = (text: string) =>
  (text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+["”’)]?|[^.!?]+$/g) || []).map((s) => s.trim()).filter((s) => s.split(" ").length >= 4);

const words = (s: string) => (plain(s).match(/\S+/g) || []).length;
const end = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);

/** The guide as plain text: for copying, the quiz it hands on, and the chat */
function guideText(g: GuideData): string {
  const out = [g.title, "", "Core concept", plain(g.concept), ""];
  if (g.table) out.push(g.table.title || "How it works", g.table.head.join(" | "), ...g.table.rows.map((r) => r.map(plain).join(" | ")), "");
  if (g.formulas.length) {
    out.push("Key formulas", ...g.formulas.map(([n, tex]) => `- ${n ? `${n}: ` : ""}${tex}`));
    if (g.variables.length) out.push("Where:", ...g.variables.map(([v, m]) => `- ${v} = ${plain(m)}`));
    out.push("");
  }
  if (g.takeaways.length) out.push("Exam takeaways", ...g.takeaways.map(([l, t]) => `- ${l ? `${l}: ` : ""}${plain(t)}`));
  return out.join("\n").trim();
}

/**
 * A one-page study guide: the core concept, a table of the main types or stages, key formulas with their variables, and exam takeaways.
 * Written on the device by Gemini Nano when it's ready (so it works offline) and in the cloud when it isn't.
 */
export function GuideView() {
  const router = useRouter();
  const status = useAiStatus();
  // Which one: its link (?id=…), or a new one just asked for on Home
  const { id, reader } = useItemId();
  const { req, phase, missing } = useStudyRequest("guide", guideGenerator, id);
  const where = req?.route === "cloud" ? "cloud" : "device";
  const language = req?.options?.language || "Auto";
  const speakers = useSpeakers(language);
  useStopVoiceOnLeave();
  const [copyLabel, setCopyLabel] = useState("Copy");

  const data = req?.guide ?? null;
  useEffect(() => {
    if (data) document.title = `${data.title} · Study guide · Scholia`;
  }, [data]);
  const original = useMemo(() => (data ? (req?.prompt || "").trim() : ""), [data, req]);
  const fromNotes = original.length > 400;

  function sayText(key: "guide" | "takeaways") {
    if (!data) return "";
    if (key === "takeaways") return data.takeaways.map(([l, t]) => end(`${l ? `${l}. ` : ""}${plain(t)}`)).join(" ");
    return end(plain(data.concept));
  }

  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(guideText(data));
      setCopyLabel("Copied");
    } catch {
      setCopyLabel("Couldn’t copy");
    }
    setTimeout(() => setCopyLabel("Copy"), 1600);
  }

  // Keep studying: a quiz or flashcards written from the guide, or the same guide written again in the cloud
  function handOff(to: "quiz" | "flashcards" | "cloud") {
    if (!data || !req) return;
    if (to === "cloud") {
      saveRequest("guide", { ...req, fresh: true, guide: undefined, libraryId: undefined, error: undefined, ai: "cloud", route: "cloud", reason: "Written again in the cloud, as you asked." });
      router.push(PATHS.guide);
      return;
    }
    const base: StudyRequest = { fresh: true, inputType: "guide", route: req.route, reason: "" };
    if (to === "quiz") {
      saveRequest("quiz", { ...base, ...(req.ai ? { ai: req.ai } : {}), prompt: guideText(data), options: { count: "10", difficulty: "Medium", language } });
      router.push(PATHS.quiz);
      return;
    }
    saveRequest("flashcards", { ...base, ...(req.ai ? { ai: req.ai } : {}), prompt: guideText(data), options: { count: "10", difficulty: "Medium", language } });
    router.push(PATHS.flashcards);
  }

  const canCloud = !!data && where === "device" && status.online && !status.deviceOnly;
  const cards = data
    ? [
        <NextCard key="q" id="toQuiz" k="Test yourself" t="Quiz" d="10 questions on this guide. See what stuck." icon={NEXT_ICONS.quiz} onClick={() => handOff("quiz")} />,
        <NextCard key="f" id="toFlashcards" k="Revise" t="Flashcards" d="10 flashcards from this guide." icon={NEXT_ICONS.flashcards} onClick={() => handOff("flashcards")} />,
        ...(canCloud
          ? [<NextCard key="c" id="toCloud" k="Second opinion" t="Write it in the cloud" d="Gemini in the cloud writes this guide again, to compare with this one." icon={<CloudIcon aria-hidden={undefined} />} onClick={() => handOff("cloud")} />]
          : []),
      ]
    : [];

  return (
    <div className="bg-main-wrapper min-h-full flex flex-col">
      {reader}
      <PageMotif />
      <main className="grow w-full relative z-10 py-6 md:py-8">
        <div className="mx-auto w-full max-w-4xl px-4 md:px-8">
          {/* Top bar */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <Link
              href={homeWithMode("guide")}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-brand-primary dark:hover:text-indigo-300 transition-colors"
            >
              <ChevronLeftIcon width={16} height={16} aria-hidden={undefined} /> New study guide{" "}
            </Link>
            <div className={`flex items-center gap-2${phase !== "ready" || !data ? " invisible" : ""}`}>
              {data && (
                <StudyChat
                  chatKey={`guide:${data.title}`}
                  kind="study guide"
                  context={() => ({
                    title: data.title,
                    intro: plain(data.concept),
                    simple: plain(data.concept),
                    examples: [],
                    chunks: [{ h: "Core concept", text: plain(data.concept) }]
                      .concat(data.table ? data.table.rows.map((r) => ({ h: data.table!.title || "How it works", text: r.map((c, i) => `${data.table!.head[i]}: ${plain(c)}`).join("; ") })) : [])
                      .concat(data.formulas.map(([n, tex]) => ({ h: "Key formulas", text: `${n ? `${n}: ` : ""}${tex}` })))
                      .concat(data.variables.map(([v, m]) => ({ h: "Key formulas", text: `${v} = ${plain(m)}` })))
                      .concat(data.takeaways.map(([l, t]) => ({ h: "Exam takeaways", text: `${l ? `${l}: ` : ""}${plain(t)}` })))
                      .concat((original ? sentences(original) : []).map((x) => ({ h: "Your notes", text: x }))),
                  })}
                  suggestions={() => ["Explain it like I’m 12", "What’s most likely to come up in an exam?"].concat(data.table?.rows[0]?.[0] ? [`Give me an example of ${plain(data.table.rows[0][0].replace(/\s*\$[^$]*\$/g, "")).toLowerCase()}`] : [])}
                />
              )}
              <button type="button" className="fc-btn" title="Copy the study guide" onClick={copy}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                  <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                </svg>
                <span className="hidden sm:inline">{copyLabel}</span>
              </button>
            </div>
          </div>

          {/* Header */}
          <div className="mb-6">
            <h1 className="mb-3 text-[1.75rem] md:text-[2.1rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">{data ? data.title : "Study guide"}</h1>
            <div className="flex flex-wrap items-center gap-2">
              {req && data && (
                <>
                  <RanBadge where={where} title="Where this study guide was written" device="Written on-device" cloud="Written in the cloud" seconds={req.seconds} />
                  {data.takeaways.length > 0 && <MetaChip icon={CHIP_ICONS.book}>{`${data.takeaways.length} takeaway${data.takeaways.length === 1 ? "" : "s"}`}</MetaChip>}
                  {req.options?.level && req.options.level !== "All Levels" && <MetaChip icon={CHIP_ICONS.level}>{req.options.level}</MetaChip>}
                  {language !== "Auto" && <MetaChip icon={CHIP_ICONS.language}>{language}</MetaChip>}
                  {req.inputType && SRC[req.inputType] && <MetaChip icon={CHIP_ICONS.source}>{fromNotes && req.inputType === "text" ? "From your notes" : SRC[req.inputType]}</MetaChip>}
                </>
              )}
            </div>
            {data && req?.reason && <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{req.reason}</p>}
          </div>

          {/* Loading */}
          {phase === "loading" && (
            <div>
              <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{req ? `Writing your study guide ${where === "cloud" ? "in the cloud" : "on your device"}…` : "Opening from your library…"}</p>
              <div className="fc-skel h-20 mb-5" style={{ borderRadius: "12px" }} />
              <div className="space-y-3">
                <div className="fc-skel h-4" />
                <div className="fc-skel h-4 w-11/12" />
                <div className="fc-skel h-4 w-4/5" />
                <div className="fc-skel h-4 w-5/6" />
              </div>
            </div>
          )}

          {/* Nothing written: opened directly, or the AI couldn't write it */}
          {phase === "ready" && !data && <EmptyResult tool="guide" error={req?.error} missing={missing} />}

          {/* The guide */}
          {phase === "ready" && data && (
            <div>
              <article className="sm-box gd-sheet">
                {data.concept && (
                  <section className="gd-sec">
                    <div className="gd-h-row">
                      <h2 className="gd-h">Core concept</h2>
                      {speakers.show && <Speaker className="sm-speak" on={speakers.on("guide")} label="Read the core concept aloud" onClick={() => speakers.toggle("guide", sayText("guide"))} />}
                    </div>
                    <p className="gd-concept">
                      <Inline text={data.concept} />
                    </p>
                  </section>
                )}
                {data.table && (
                  <section className="gd-sec">
                    <h2 className="gd-h">{data.table.title || "How it works"}</h2>
                    <TableBlock title="" head={data.table.head} rows={data.table.rows} />
                  </section>
                )}
                {data.formulas.length > 0 && (
                  <section className="gd-sec">
                    <h2 className="gd-h">{data.variables.length ? "Key formulas & variables" : "Key formulas"}</h2>
                    <ul className="gd-formulas">
                      {data.formulas.map(([name, tex], i) => (
                        <li key={i}>
                          {name && <p className="gd-formula-name">{name}</p>}
                          <TeXBlock tex={tex} fallback={<code className="rx-ic">{tex}</code>} />
                        </li>
                      ))}
                    </ul>
                    {data.variables.length > 0 && (
                      <>
                        <p className="gd-where">Where:</p>
                        <ul className="gd-vars">
                          {data.variables.map(([sym, meaning], i) => (
                            <li key={i}>
                              <Inline text={`$${sym}$`} /> <span className="gd-eq">=</span> <Inline text={meaning} />
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </section>
                )}
                {data.takeaways.length > 0 && (
                  <section className="gd-sec">
                    <div className="gd-h-row">
                      <h2 className="gd-h">Exam takeaways</h2>
                      {speakers.show && <Speaker className="sm-speak" on={speakers.on("takeaways")} label="Read the takeaways aloud" onClick={() => speakers.toggle("takeaways", sayText("takeaways"))} />}
                    </div>
                    <ul className="gd-takeaways">
                      {data.takeaways.map(([l, t], i) => (
                        <li key={i}>
                          {l && <b>{l}: </b>}
                          <Bold text={t} />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {where === "device" && (
                  <p className="gd-check">Written by Gemini Nano on your device. Small models can get a fact wrong, so check anything surprising against your notes{canCloud ? ", or have the cloud write it again below" : ""}.</p>
                )}
              </article>
              {/* Keep studying */}
              <section className="mt-8">
                <h2 className="mb-3 text-sm font-semibold text-brand-dark dark:text-white">Keep studying</h2>
                <div className={`grid gap-4 ${cards.length === 3 ? "sm-next-3" : cards.length === 2 ? "sm-next-2" : ""}`}>{cards}</div>
              </section>
              {/* What it was written from */}
              {fromNotes && (
                <details className="sm-box sm-original mt-8">
                  <summary>
                    <span>
                      Your notes <span className="ml-1 tabular-nums text-xs font-normal text-gray-400">{`${words(original).toLocaleString()} words`}</span>
                    </span>
                    <ChevronDownIcon width={18} height={18} aria-hidden={undefined} />
                  </summary>
                  <p className="sm-original-text">{original}</p>
                </details>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
