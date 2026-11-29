"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ToolMode } from "@/types";
import { LIBRARY_TYPES, TOOL_ORDER, removeFromLibrary, useLibrary, type SavedStudy } from "@/lib/library";
import { itemPath } from "@/lib/routes";
import { useShell } from "@/components/sites/scholia/shell/shell-context";
import { ChipIcon, LibraryIcon } from "@/components/sites/scholia/icons";
import { LibraryCard } from "./library-card";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";

type Sort = "recent" | "oldest" | "az" | "progress";

const SORTS: [Sort, string][] = [
  ["recent", "Recent"],
  ["oldest", "Oldest"],
  ["az", "A–Z"],
  ["progress", "Least progress"],
];

const FILTER_ON = "shrink-0 whitespace-nowrap px-3 py-1.5 text-sm font-medium rounded-md bg-brand-primary text-white transition-colors";
const FILTER_OFF =
  "shrink-0 whitespace-nowrap px-3 py-1.5 text-sm font-medium rounded-md border border-gray-200 dark:border-surface-container-high bg-transparent hover:bg-gray-50 dark:hover:bg-surface-container text-brand-dark dark:text-white transition-colors";

// Pagination: Previous, numbers with "...", Next
const PER_PAGE = 6;
const BTN = "text-sm font-medium transition-colors";
const OUTLINE = "border border-gray-200 dark:border-surface-container-high text-brand-dark dark:text-white hover:bg-gray-50 dark:hover:bg-surface-container";
const OFF = "border border-gray-200 dark:border-surface-container-high text-gray-400 dark:text-gray-600 cursor-not-allowed";

function pageList(page: number, total: number): (number | "...")[] {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "...")[] = [1];
  if (page > 3) out.push("...");
  for (let i = Math.max(2, page - 1); i <= Math.min(total - 1, page + 1); i++) out.push(i);
  if (page < total - 2) out.push("...");
  out.push(total);
  return out;
}

const SORT_BY: Record<Sort, (a: SavedStudy, b: SavedStudy) => number> = {
  recent: (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime(),
  oldest: (a, b) => new Date(a.savedAt).getTime() - new Date(b.savedAt).getTime(),
  az: (a, b) => a.title.localeCompare(b.title),
  progress: (a, b) => (a.progress ?? 101) - (b.progress ?? 101),
};

export function LibraryView() {
  const { mainRef } = useShell();
  const router = useRouter();
  const items = useLibrary();
  // Open a saved item at its own link (no AI call, it's already written)
  const open = (item: SavedStudy) => router.push(itemPath(item.type, item.id));
  const [query, setQuery] = useState("");
  const [type, setType] = useState<ToolMode | "all">("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [sortOpen, setSortOpen] = useState(false);
  const [page, setPage] = useState(1);
  const searchRef = useRef<HTMLInputElement>(null);
  const sortRef = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => (type === "all" || i.type === type) && (!q || `${i.title} ${i.meta} ${LIBRARY_TYPES[i.type].label}`.toLowerCase().includes(q)))
      .sort(SORT_BY[sort]);
  }, [items, query, type, sort]);
  const total = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const current = Math.min(page, total);

  // Sidebar "Search" opens this page with #search
  useEffect(() => {
    const focus = () => {
      if (location.hash === "#search") searchRef.current?.focus();
    };
    focus();
    window.addEventListener("hashchange", focus);
    return () => window.removeEventListener("hashchange", focus);
  }, []);

  useEffect(() => {
    if (!sortOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false);
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [sortOpen]);

  const goTo = (p: number) => {
    setPage(p);
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const filters: { key: ToolMode | "all"; name: string; n: number }[] = [
    { key: "all", name: "All", n: items.length },
    ...TOOL_ORDER.map((key) => ({ key, name: LIBRARY_TYPES[key].plural, n: items.filter((i) => i.type === key).length })),
  ];

  return (
    <div className="bg-main-wrapper min-h-full flex flex-col">
      <PageMotif />
      <main className="grow w-full relative z-10 py-10">
        <div className="mx-auto w-full max-w-7xl px-4 md:px-8">
          {/* Header */}
          <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="mb-2 text-[2rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">Your Library</h1>
              <p className="text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                <ChipIcon width={16} height={16} aria-hidden={undefined} />
                {"Everything you've studied, saved on this device. Open it any time, even offline."}
              </p>
            </div>
            <div className="relative w-full md:w-64 shrink-0 flex items-center">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                ref={searchRef}
                id="librarySearch"
                type="search"
                placeholder="Search your library…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 pl-10 pr-4 rounded-lg border border-gray-200 dark:border-surface-container-high bg-white dark:bg-surface-container text-sm text-brand-dark dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:outline-hidden focus:ring-2 focus:ring-brand-primary focus:border-transparent transition-all shadow-xs"
              />
            </div>
          </div>

          {/* Filters + sort */}
          <div className="mb-8 flex flex-row items-start justify-between gap-4">
            <div id="typeFilters" className="flex gap-2 flex-1 min-w-0 overflow-x-auto md:flex-wrap md:overflow-visible [scrollbar-width:none]">
              {filters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={f.key === type ? FILTER_ON : FILTER_OFF}
                  onClick={() => {
                    setType(f.key);
                    setPage(1);
                  }}
                >
                  {f.name} <span className="ml-1 opacity-60 text-xs tabular-nums">{f.n}</span>
                </button>
              ))}
            </div>
            <div className="relative shrink-0" id="sort-dropdown" ref={sortRef}>
              <button
                type="button"
                id="sort-dropdown-button"
                className="flex items-center justify-between w-36 gap-1.5 border border-gray-200 dark:border-surface-container-high bg-white dark:bg-surface-container text-brand-dark dark:text-white px-3 py-1.5 rounded-md hover:border-brand-primary/50 transition-colors text-sm font-medium"
                onClick={() => setSortOpen((o) => !o)}
              >
                <span>{SORTS.find(([k]) => k === sort)?.[1]}</span>
                <svg fill="none" className="shrink-0" height="14" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="14">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              <div
                className={`${sortOpen ? "flex" : "hidden"} absolute right-0 top-full mt-2 w-40 bg-white dark:bg-surface-container-high border border-gray-100 dark:border-[#333535] rounded-lg shadow-lg overflow-hidden flex-col z-20`}
              >
                {SORTS.map(([key, label], i) => (
                  <button
                    key={key}
                    type="button"
                    className={`sort-option text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-surface-container transition-colors text-brand-dark dark:text-white w-full${
                      i < SORTS.length - 1 ? " border-b border-gray-50 dark:border-surface-container" : ""
                    }`}
                    onClick={() => {
                      setSort(key);
                      setSortOpen(false);
                      setPage(1);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="mb-4 text-sm text-gray-500 dark:text-gray-400 tabular-nums">{`${list.length} item${list.length === 1 ? "" : "s"}`}</p>

          {list.length > 0 ? (
            <>
              {/* Grid */}
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {list.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((item) => (
                  <LibraryCard key={item.id} item={item} onOpen={() => open(item)} onDelete={() => removeFromLibrary([item.id])} />
                ))}
              </div>
              {/* Pagination */}
              <nav aria-label="Library pages" className="mt-12 flex items-center justify-center gap-2">
                {total > 1 && (
                  <>
                    <button
                      type="button"
                      className={`px-3 py-1.5 rounded-md ${current === 1 ? OFF : OUTLINE} ${BTN}`}
                      disabled={current === 1}
                      onClick={() => goTo(current - 1)}
                    >
                      Previous
                    </button>
                    {pageList(current, total).map((p, i) =>
                      p === "..." ? (
                        <span key={`gap${i}`} className="text-gray-500 dark:text-gray-400 px-1">
                          ...
                        </span>
                      ) : p === current ? (
                        <button key={p} type="button" aria-current="page" className={`w-8 h-8 flex items-center justify-center rounded-md bg-brand-primary text-white ${BTN}`}>
                          {p}
                        </button>
                      ) : (
                        <button key={p} type="button" aria-label={`Page ${p}`} className={`w-8 h-8 flex items-center justify-center rounded-md ${OUTLINE} ${BTN}`} onClick={() => goTo(p)}>
                          {p}
                        </button>
                      ),
                    )}
                    <button
                      type="button"
                      className={`px-3 py-1.5 rounded-md ${current === total ? OFF : OUTLINE} ${BTN}`}
                      disabled={current === total}
                      onClick={() => goTo(current + 1)}
                    >
                      Next
                    </button>
                  </>
                )}
              </nav>
            </>
          ) : (
            /* Empty state */
            <div className="flex min-h-80 flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-200 dark:border-surface-container-high bg-gray-50/50 dark:bg-surface-container/30 p-12 text-center">
              <LibraryIcon className="mb-4 h-12 w-12 text-gray-400 dark:text-gray-500" strokeWidth="1.5" aria-hidden={undefined} />
              <h3 className="mb-2 text-lg font-semibold text-brand-dark dark:text-white">{items.length ? "Nothing found" : "Your library is empty"}</h3>
              <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
                {items.length ? "Try another search or filter." : "Every lesson, summary, quiz and flashcard deck Scholia makes for you is saved here, on this device."}
              </p>
              <Link href="/" className="inline-flex items-center justify-center gap-2 bg-brand-primary text-white px-4 py-2.5 rounded-md text-sm font-medium hover:bg-indigo-700 transition-colors">
                Start studying
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
