"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { homeWithMode, LEARN_PREFILL_KEY, PATHS } from "@/lib/routes";
import { writeString } from "@/lib/storage";
import { saveRequest, useStudyRequest, type StudyRequest } from "@/hooks/use-study-request";
import { summaryGenerator } from "@/lib/ai/study";
import { useItemId } from "@/hooks/use-item-id";
import { useSpeakers, useStopVoiceOnLeave } from "@/hooks/use-voice";
import { ChevronDownIcon, ChevronLeftIcon } from "@/components/sites/scholia/icons";
import { StudyChat } from "@/components/sites/scholia/study-chat/study-chat";
import { Bold, CHIP_ICONS, EmptyResult, MetaChip, NEXT_ICONS, NextCard, plain, RanBadge, Speaker } from "@/components/sites/scholia/result/result-parts";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";
import { Rich } from "@/components/sites/scholia/rich/rich-text";

type Length = "Short" | "Medium" | "Detailed";
type Format = "Bullet points" | "Paragraph";
const LEVEL: Record<Length, number> = { Short: 1, Medium: 2, Detailed: 3 };
const SRC: Record<string, string> = { text: "From text", document: "From a document", image: "From an image", lesson: "From your lesson" };

/** The original text in sentences, so the chat can quote it */
const sentences = (text: string) =>
  (text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+["”’)]?|[^.!?]+$/g) || []).map((s) => s.trim()).filter((s) => s.split(" ").length >= 4);

const words = (s: string) => (plain(s).match(/\S+/g) || []).length;

export function SummaryView() {
  const router = useRouter();
  // Which one: its link (?id=…), or a new one just asked for on Home
  const { id, reader } = useItemId();
  const { req, phase, missing } = useStudyRequest("summary", summaryGenerator, id);
  const where = req?.route === "cloud" ? "cloud" : "device";
  const language = req?.options?.language || "Auto";
  const speakers = useSpeakers(language);
  useStopVoiceOnLeave();

  const [length, setLength] = useState<Length>("Medium");
  const [format, setFormat] = useState<Format>("Bullet points");
  const [copyLabel, setCopyLabel] = useState("Copy");
  const [fadeKey, setFadeKey] = useState(0);

  // Length / format start from what the home page asked for
  useEffect(() => {
    if (!req) return;
    const o = req.options || {};
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (o.length && o.length in LEVEL) setLength(o.length as Length);
    if (o.format === "Paragraph" || o.format === "Bullet points") setFormat(o.format);
  }, [req]);

  // The summary the AI wrote for this request (nothing to show without one)
  const data = req?.summary ?? null;
  useEffect(() => {
    if (data) document.title = `${data.title} · Summary · Scholia`;
  }, [data]);

  // A point that is only a drawing, table or code belongs to the point before it (no bullet of its own)
  const pts = data
    ? data.points
        .filter(([l]) => l <= LEVEL[length])
        .map(([, t]) => t)
        .reduce<string[]>((out, t) => {
          if (out.length && /^\s*(```|\$\$|\|)/.test(t)) out[out.length - 1] += `\n${t}`;
          else out.push(t);
          return out;
        }, [])
    : [];
  const original = useMemo(() => (data ? (req?.prompt || "").trim() : ""), [data, req]);
  const sumW = pts.reduce((a, p) => a + words(p), 0);
  const origW = original ? words(original) : 0;
  const shorter = origW ? Math.max(0, Math.round((1 - sumW / origW) * 100)) : 0;

  function choose(next: { length?: Length; format?: Format }) {
    speakers.stop();
    if (next.length) setLength(next.length);
    if (next.format) setFormat(next.format);
    setFadeKey((k) => k + 1);
  }

  // Reads what is on screen, so it follows the Length and Format you picked
  function sayText(key: "sum" | "terms") {
    if (!data) return "";
    if (key === "terms") return data.terms.map(([t, d]) => `${t}. ${d}`).join(" ");
    const end = (t: string) => (/[.!?]$/.test(t) ? t : t + ".");
    return [plain(data.tldr), ...(format === "Paragraph" ? [pts.map(plain).join(" ")] : pts.map(plain))].map(end).join(" ");
  }

  async function copy() {
    if (!data) return;
    const p = pts.map(plain);
    const text = `${data.title}\n\n${plain(data.tldr)}\n\n` + (format === "Paragraph" ? p.join(" ") : p.map((x) => `• ${x}`).join("\n"));
    try {
      await navigator.clipboard.writeText(text);
      setCopyLabel("Copied");
    } catch {
      setCopyLabel("Couldn’t copy");
    }
    setTimeout(() => setCopyLabel("Copy"), 1600);
  }

  // Keep learning hand-offs
  function handOff(to: "learn" | "quiz" | "flashcards") {
    if (!data || !req) return;
    const base: StudyRequest = { fresh: true, inputType: "summary", route: req.route, reason: req.reason || "" };
    if (to === "learn") {
      writeString(LEARN_PREFILL_KEY, `Teach me ${data.topic}, step by step. Here's my summary so far:\n\n${pts.map((p) => `- ${plain(p)}`).join("\n")}`, "session");
      router.push(homeWithMode("learn"));
      return;
    }
    if (to === "quiz") {
      saveRequest("quiz", {
        ...base,
        title: data.title,
        topic: data.topic,
        questions: data.quiz,
        tags: data.quiz.map(() => data.title),
        options: { count: String(data.quiz.length), difficulty: "Medium", language },
      });
      router.push(PATHS.quiz);
      return;
    }
    saveRequest("flashcards", { ...base, title: `${data.title}: key terms`, cards: data.terms, options: { count: String(data.terms.length), difficulty: "Medium", language } });
    router.push(PATHS.flashcards);
  }

  const cards = data
    ? [
        <NextCard key="l" id="toLearn" k="Learn" t="Lesson" d={`A step-by-step lesson on ${data.topic}, with diagrams and checks.`} icon={NEXT_ICONS.learn} onClick={() => handOff("learn")} />,
        ...(data.quiz.length
          ? [<NextCard key="q" id="toQuiz" k="Test yourself" t="Quiz" d={`${data.quiz.length} questions on this summary. See what stuck.`} icon={NEXT_ICONS.quiz} onClick={() => handOff("quiz")} />]
          : []),
        ...(data.terms.length
          ? [<NextCard key="f" id="toFlashcards" k="Revise" t="Flashcards" d={`${data.terms.length} flashcards from the key terms.`} icon={NEXT_ICONS.flashcards} onClick={() => handOff("flashcards")} />]
          : []),
      ]
    : [];

  const why = data ? req?.reason || "" : "";

  return (
    <div className="bg-main-wrapper min-h-full flex flex-col">
      {reader}
      <PageMotif />
      <main className="grow w-full relative z-10 py-6 md:py-8">
        <div className="mx-auto w-full max-w-5xl px-4 md:px-8">
          {/* Top bar */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <Link
              href={homeWithMode("summary")}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-brand-primary dark:hover:text-indigo-300 transition-colors"
            >
              <ChevronLeftIcon width={16} height={16} aria-hidden={undefined} /> New summary{" "}
            </Link>
            <div className={`flex items-center gap-2${phase !== "ready" || !data ? " invisible" : ""}`}>
              {data && (
                <StudyChat
                  chatKey={`summary:${data.title}`}
                  kind="summary"
                  context={() => ({
                    title: data.title,
                    intro: plain(data.tldr),
                    simple: plain(data.tldr),
                    examples: [],
                    chunks: data.points
                      .map(([, t]) => ({ h: data.title, text: plain(t) }))
                      .concat(data.terms.map(([t, d]) => ({ h: "Key terms", text: `${t}: ${d.replace(/\.$/, "")}.` })))
                      .concat((original ? sentences(original) : []).map((x) => ({ h: "Original text", text: x }))),
                  })}
                  suggestions={() => ["Explain it like I’m 12", "What’s the most important point?"].concat(data.terms.length ? [`What does ${data.terms[0][0]} mean?`] : ["Sum it up in one line"])}
                />
              )}
              <button type="button" className="fc-btn" title="Copy the summary" onClick={copy}>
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
            <h1 className="mb-3 text-[1.75rem] md:text-[2.1rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">{data ? data.title : "Summary"}</h1>
            <div className="flex flex-wrap items-center gap-2">
              {req && data && (
                <>
                  <RanBadge where={where} title="Where this summary was made" device="Summarized on-device" cloud="Summarized in the cloud" seconds={req.seconds} />
                  <MetaChip icon={CHIP_ICONS.book}>{`${pts.length} key point${pts.length === 1 ? "" : "s"}`}</MetaChip>
                  <MetaChip icon={CHIP_ICONS.level}>{length}</MetaChip>
                  {language !== "Auto" && <MetaChip icon={CHIP_ICONS.language}>{language}</MetaChip>}
                  {req.inputType && SRC[req.inputType] && <MetaChip icon={CHIP_ICONS.source}>{SRC[req.inputType]}</MetaChip>}
                </>
              )}
            </div>
            {why && <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{why}</p>}
          </div>

          {/* Loading */}
          {phase === "loading" && (
            <div>
              <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{req ? `Summarizing ${where === "cloud" ? "in the cloud" : "on your device"}…` : "Opening from your library…"}</p>
              <div className="fc-skel h-16 mb-5" style={{ borderRadius: "12px" }} />
              <div className="space-y-3">
                <div className="fc-skel h-4" />
                <div className="fc-skel h-4 w-11/12" />
                <div className="fc-skel h-4 w-4/5" />
                <div className="fc-skel h-4 w-5/6" />
              </div>
            </div>
          )}

          {/* Nothing written: opened directly, or the AI couldn't write it */}
          {phase === "ready" && !data && <EmptyResult tool="summary" error={req?.error} missing={missing} />}

          {/* Result */}
          {phase === "ready" && data && (
            <div>
              <div className="sm-layout">
                <div className="min-w-0 flex flex-col">
                  <section className="sm-box flex-1">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="qz-scope" role="radiogroup" aria-label="Length">
                        {(["Short", "Medium", "Detailed"] as Length[]).map((v) => (
                          <button key={v} type="button" role="radio" className={v === length ? "active" : ""} aria-checked={v === length} onClick={() => choose({ length: v })}>
                            {v}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="qz-scope" role="radiogroup" aria-label="Format">
                          {(
                            [
                              ["Bullet points", "Bullets"],
                              ["Paragraph", "Paragraph"],
                            ] as [Format, string][]
                          ).map(([v, label]) => (
                            <button key={v} type="button" role="radio" className={v === format ? "active" : ""} aria-checked={v === format} onClick={() => choose({ format: v })}>
                              {label}
                            </button>
                          ))}
                        </div>
                        {speakers.show && <Speaker className="sm-speak" on={speakers.on("sum")} label="Read the summary aloud" onClick={() => speakers.toggle("sum", sayText("sum"))} />}
                      </div>
                    </div>
                    <div className="sm-tldr mb-5">
                      <p className="sm-k mb-1">In one line</p>
                      <p>
                        <Bold text={data.tldr} />
                      </p>
                    </div>
                    <div key={fadeKey} className="sm-fade">
                      {format === "Paragraph" ? (
                        <p className="sm-para">
                          {pts.map((p, i) => (
                            <span key={i}>
                              {i > 0 && " "}
                              <Bold text={p} />
                            </span>
                          ))}
                        </p>
                      ) : (
                        <ul className="sm-points">
                          {pts.map((p, i) => (
                            <li key={i}>
                              <Rich text={p} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </section>
                </div>
                {/* Side: at a glance + key terms */}
                <aside className="space-y-4">
                  <section className="sm-box">
                    <p className="sm-k mb-1">At a glance</p>
                    <div className="sm-stat">
                      <span>Shorter by</span>
                      <b>{origW ? `${shorter}%` : "—"}</b>
                    </div>
                    <div className="sm-meter" aria-hidden="true">
                      <span style={{ width: `${shorter}%` }} />
                    </div>
                    <div className="sm-stat">
                      <span>Original</span>
                      <b>{origW ? `${origW.toLocaleString()} words` : "—"}</b>
                    </div>
                    <div className="sm-stat">
                      <span>Summary</span>
                      <b>{`${sumW} words`}</b>
                    </div>
                    <div className="sm-stat">
                      <span>Reading time</span>
                      <b>{`${Math.max(1, Math.round(sumW / 200))} min`}</b>
                    </div>
                  </section>
                  {data.terms.length > 0 && (
                    <section className="sm-box">
                      <div className="sm-k-row mb-1">
                        <p className="sm-k">Key terms</p>
                        {speakers.show && <Speaker className="sm-speak" on={speakers.on("terms")} label="Read the key terms aloud" onClick={() => speakers.toggle("terms", sayText("terms"))} />}
                      </div>
                      <div>
                        {data.terms.map(([t, d]) => (
                          <div key={t} className="sm-term">
                            <b>
                              <Bold text={t} />
                            </b>
                            <Bold text={d} />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </aside>
              </div>
              {/* Keep learning (full width, so three cards fit side by side) */}
              <section className="mt-8">
                <h2 className="mb-3 text-sm font-semibold text-brand-dark dark:text-white">Keep learning</h2>
                <div className={`grid gap-4 ${cards.length === 3 ? "sm-next-3" : cards.length === 2 ? "sm-next-2" : ""}`}>{cards}</div>
              </section>
              {/* Original */}
              {original && (
                <details className="sm-box sm-original mt-8">
                  <summary>
                    <span>
                      Original text <span className="ml-1 tabular-nums text-xs font-normal text-gray-400">{`${words(original).toLocaleString()} words`}</span>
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
