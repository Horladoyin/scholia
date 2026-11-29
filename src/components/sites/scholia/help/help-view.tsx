"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDownIcon } from "@/components/sites/scholia/icons";
import { FAQ_TOPICS, FAQS, type FaqTopic } from "./faq-data";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";

const TOPIC_ON = "shrink-0 px-3 py-1.5 text-sm font-medium rounded-md bg-brand-primary text-white transition-colors";
const TOPIC_OFF =
  "shrink-0 px-3 py-1.5 text-sm font-medium rounded-md border border-gray-200 dark:border-surface-container-high bg-transparent hover:bg-gray-50 dark:hover:bg-surface-container text-brand-dark dark:text-white transition-colors";

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The question text with the search term marked */
function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escRe(query)})`, "ig"));
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>;
}

const QUICK_START: [string, string][] = [
  ["Pick a tool", "Study guide, Quiz or Flashcards, from the tabs on the home page."],
  ["Add your question or notes", "Pick Text, Document or Image, then type, paste, drop a file or use your voice."],
  ["Study, even offline", "Your work runs on your device and is saved to your Library."],
];

export function HelpView() {
  const [topic, setTopic] = useState<FaqTopic | "all">("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const q = search.trim().toLowerCase();

  const visible = FAQS.filter((f) => (topic === "all" || f.topic === topic) && (!q || `${f.q} ${f.text}`.toLowerCase().includes(q)));
  const lastId = visible.length ? visible[visible.length - 1].id : null;

  // /help#q7 opens that question
  useEffect(() => {
    const fromHash = () => {
      const id = location.hash.slice(1);
      if (!FAQS.some((f) => f.id === id)) return;
      setOpen((s) => new Set(s).add(id));
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" }));
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  return (
    <div className="bg-main-wrapper min-h-full">
      <PageMotif centered />
      <main className="w-full relative z-10 py-10">
        <div className="mx-auto w-full max-w-4xl px-4 md:px-8">
          {/* Header */}
          <div className="text-center mb-8">
            <h1 className="mb-2 text-[2rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">{"Help & FAQ"}</h1>
            <p className="text-gray-500 dark:text-gray-400">Answers to common questions about studying with Scholia.</p>
            <div className="relative max-w-xl mx-auto mt-6">
              <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                id="helpSearch"
                type="search"
                placeholder="Search for a question…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-12 pl-12 pr-4 rounded-xl border border-gray-200 dark:border-surface-container-high bg-white dark:bg-surface-container text-[15px] text-brand-dark dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:outline-hidden focus:ring-2 focus:ring-brand-primary focus:border-transparent transition-all shadow-xs"
              />
            </div>
          </div>

          {/* Quick start */}
          {!q && (
            <div className="grid gap-4 sm:grid-cols-3 mb-10">
              {QUICK_START.map(([title, text], i) => (
                <div key={title} className="set-card p-5">
                  <p className="set-label flex items-center gap-2">
                    <span className="step-n">{i + 1}</span>
                    {title}
                  </p>
                  <p className="set-help">{text}</p>
                </div>
              ))}
            </div>
          )}

          {/* Topics */}
          <div className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible no-scrollbar mb-4 -mx-1 px-1">
            {FAQ_TOPICS.map(([key, name]) => (
              <button key={key} type="button" className={key === topic ? TOPIC_ON : TOPIC_OFF} onClick={() => setTopic(key)}>
                {name}
              </button>
            ))}
          </div>

          {/* Questions */}
          {visible.length > 0 ? (
            <div className="set-card overflow-hidden">
              {visible.map((f) => (
                <details
                  key={f.id}
                  id={f.id}
                  className="faq"
                  open={open.has(f.id)}
                  style={f.id === lastId ? { borderBottomWidth: 0 } : undefined}
                  onToggle={(e) => {
                    const isOpen = e.currentTarget.open;
                    setOpen((s) => {
                      if (s.has(f.id) === isOpen) return s;
                      const next = new Set(s);
                      if (isOpen) next.add(f.id);
                      else next.delete(f.id);
                      return next;
                    });
                  }}
                >
                  <summary>
                    <span className="q">
                      <Highlight text={f.q} query={q} />
                    </span>
                    <ChevronDownIcon className="chev" width={18} height={18} aria-hidden={undefined} />
                  </summary>
                  <div className="answer">{f.a}</div>
                </details>
              ))}
            </div>
          ) : (
            <div className="set-card p-10 text-center">
              <p className="set-label">No questions match your search</p>
              <p className="set-help">Try different words, or pick another topic.</p>
            </div>
          )}

          {/* Still stuck */}
          <div
            className="mt-10 rounded-2xl p-6 md:p-8 text-white flex flex-col md:flex-row md:items-center justify-between gap-5"
            style={{ background: "linear-gradient(135deg,#4F46E5,#4338ca 55%,#10b981)" }}
          >
            <div>
              <p className="text-lg font-semibold">Still stuck?</p>
              <p className="text-sm text-indigo-100 mt-1">Check that the on-device AI is ready, or ask Scholia to explain the feature step by step.</p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Link href="/settings/#ai" className="h-10 px-4 inline-flex items-center rounded-lg bg-white text-brand-primary text-sm font-semibold hover:bg-gray-100 transition-colors">
                Check AI status
              </Link>
              <Link href="/?mode=guide" className="h-10 px-4 inline-flex items-center rounded-lg border border-white/40 text-white text-sm font-semibold hover:bg-white/10 transition-colors">
                Make a study guide
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
