"use client";

import { useEffect, useState } from "react";
import type { LibraryItem, ToolMode, Where } from "@/types";
import type { StudyRequest } from "@/hooks/use-study-request";
import { readJson, remove, writeJson } from "@/lib/storage";

/**
 * The study library: everything Scholia has written for you. This browser keeps it (localStorage), so it opens
 * instantly and offline, and each change is copied to your account in Firestore (lib/library-sync.ts), so it
 * follows you to another device when you sign in.
 * Shared by the sidebar ("Recent"), /library and /settings. Each item keeps the full request, so
 * opening it shows the same lesson, summary, quiz or deck again without asking the AI.
 */

/** The type label on a library card: neutral, with the type's icon in the brand colour */
const LABEL = "text-gray-600 dark:text-gray-300 ring-1 ring-inset ring-gray-200 dark:ring-surface-container-high [&_svg]:text-brand-primary dark:[&_svg]:text-indigo-300";

export const LIBRARY_TYPES: Record<ToolMode, { label: string; plural: string; action: string; chip: string }> = {
  learn: { label: "Lesson", plural: "Lessons", action: "Continue", chip: LABEL },
  summary: { label: "Summary", plural: "Summaries", action: "Read", chip: LABEL },
  quiz: { label: "Quiz", plural: "Quizzes", action: "Retake quiz", chip: LABEL },
  flashcards: { label: "Flashcards", plural: "Flashcards", action: "Study cards", chip: LABEL },
};

export const TOOL_ORDER: ToolMode[] = ["learn", "summary", "quiz", "flashcards"];

export interface SavedStudy extends LibraryItem {
  request: StudyRequest;
  /** Last change (ISO), so the newer copy wins when this browser and the cloud differ */
  updatedAt?: string;
}

/** Where changes go besides this browser (set by the Firestore sync once someone has an account) */
interface LibraryCloud {
  push(items: SavedStudy[]): void;
  clear(): void;
  /** Delete these items from the account */
  remove(ids: string[]): void;
}
let cloud: LibraryCloud | null = null;
export function setLibraryCloud(c: LibraryCloud | null) {
  cloud = c;
}

const KEY = "scholia.library";
const MAX_ITEMS = 200;
/** Fired in this tab when the library changes (other tabs get the storage event) */
const CHANGED = "scholia:library";

export function loadLibrary(): SavedStudy[] {
  const items = readJson<SavedStudy[]>(KEY, []);
  return Array.isArray(items) ? items : [];
}

/** One saved item, or null if it isn't in this browser's library (yet: the sync may still bring it) */
export function findInLibrary(id: string): SavedStudy | null {
  return loadLibrary().find((x) => x.id === id) ?? null;
}

/** Call `fn` when the library changes, in this tab or another. Returns the unsubscribe. */
export function onLibraryChange(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) fn();
  };
  window.addEventListener(CHANGED, fn);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** Write the library in this browser; `changed` items are also sent to the cloud */
function store(items: SavedStudy[], changed: SavedStudy[] = []) {
  writeJson(KEY, items.slice(0, MAX_ITEMS));
  window.dispatchEvent(new Event(CHANGED));
  if (changed.length) cloud?.push(changed);
}

/** Replace the library in this browser with what the cloud sync worked out (not sent back to the cloud) */
export function replaceLocalLibrary(items: SavedStudy[]) {
  store([...items].sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
}

/** Title and a short description of what was made, from the generated content */
function describe(tool: ToolMode, r: StudyRequest): { title: string; meta: string } | null {
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  if (tool === "learn" && r.course) return { title: r.course.roadmap.title, meta: n(r.course.roadmap.topics.length, "topic") };
  if (tool === "learn" && r.lesson) return { title: r.lesson.outline.title, meta: n(r.lesson.outline.parts.length, "part") };
  if (tool === "summary" && r.summary) return { title: r.summary.title, meta: n(r.summary.points.filter(([l]) => l === 1).length, "key point") };
  if (tool === "quiz" && r.questions?.length) return { title: r.title || "Quiz", meta: n(r.questions.length, "question") };
  if (tool === "flashcards" && r.cards?.length) return { title: r.title || "Flashcards", meta: n(r.cards.length, "card") };
  return null;
}

/** Save something the AI just wrote. Returns its id, or "" if there was nothing to save. */
export function saveToLibrary(tool: ToolMode, r: StudyRequest, where: Where): string {
  const d = describe(tool, r);
  if (!d) return "";
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const item: SavedStudy = { id, type: tool, title: d.title, meta: d.meta, progress: null, savedAt: now, updatedAt: now, where, request: { ...r, fresh: false, libraryId: id } };
  store([item, ...loadLibrary()], [item]);
  return id;
}

/** Keep a saved item's request current (a lesson gains its parts as they are written) */
export function updateLibraryRequest(id: string | undefined, r: StudyRequest) {
  if (!id) return;
  const items = loadLibrary();
  const i = items.findIndex((x) => x.id === id);
  if (i < 0) return;
  items[i] = { ...items[i], request: { ...r, fresh: false, libraryId: id }, updatedAt: new Date().toISOString() };
  store(items, [items[i]]);
}

/** Record progress (0–100) on a saved item, e.g. a quiz score or cards known */
export function setLibraryProgress(id: string | undefined, progress: number, meta?: string) {
  if (!id) return;
  const items = loadLibrary();
  const i = items.findIndex((x) => x.id === id);
  if (i < 0) return;
  items[i] = { ...items[i], progress: Math.round(Math.min(100, Math.max(0, progress))), ...(meta ? { meta } : {}), updatedAt: new Date().toISOString() };
  store(items, [items[i]]);
}

/** Clear the library here and in your account */
export function clearLibrary() {
  remove(KEY);
  window.dispatchEvent(new Event(CHANGED));
  cloud?.clear();
}

/** Ids of deleted items, so a copy still in the cloud (or its offline cache) isn't brought back by the sync */
const DELETED_KEY = "scholia.library.deleted";
const MAX_DELETED = 500;

export function deletedIds(): Set<string> {
  const ids = readJson<string[]>(DELETED_KEY, []);
  return new Set(Array.isArray(ids) ? ids : []);
}

/** Delete items here and in your account */
export function removeFromLibrary(ids: string[]) {
  if (!ids.length) return;
  const gone = new Set(ids);
  writeJson(DELETED_KEY, [...ids, ...[...deletedIds()].filter((x) => !gone.has(x))].slice(0, MAX_DELETED));
  store(loadLibrary().filter((x) => !gone.has(x.id)));
  cloud?.remove(ids);
}

/** Forget this browser's copy only (after signing out: it stays in the account) */
export function forgetLocalLibrary() {
  remove(KEY);
  window.dispatchEvent(new Event(CHANGED));
}

/** The library, kept in sync with this tab and others. Empty until read in the browser. */
export function useLibrary(): SavedStudy[] {
  const [items, setItems] = useState<SavedStudy[]>([]);
  useEffect(() => {
    const sync = () => setItems(loadLibrary());
    sync();
    return onLibraryChange(sync);
  }, []);
  return items;
}

export function timeAgo(iso: string): string {
  const h = (Date.now() - new Date(iso).getTime()) / 3600e3;
  if (h < 1) return "Just now";
  if (h < 24) return `${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  const w = Math.round(d / 7);
  return w === 1 ? "Last week" : `${w} weeks ago`;
}
