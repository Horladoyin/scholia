"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SavedCourse, SavedLesson, SummaryData, ToolMode, Where } from "@/types";
import { readJson, remove, writeJson } from "@/lib/storage";
import { itemPath, requestKey } from "@/lib/routes";
import { hybridConfigured, type Preference } from "@/lib/ai/hybrid";
import { loadSettings } from "@/hooks/use-settings";
import { findInLibrary, onLibraryChange, saveToLibrary } from "@/lib/library";

/** What the home page (or another result page) hands to a tool page through sessionStorage. */
export interface StudyRequest {
  fresh?: boolean;
  prompt?: string;
  inputType?: string;
  fileName?: string;
  fileNames?: string[];
  route?: "device" | "cloud";
  /** Where the user chose to run it in the composer (absent: Hybrid) */
  ai?: "device" | "cloud";
  reason?: string;
  seconds?: string;
  options?: Record<string, string>;
  title?: string;
  topic?: string;
  /** [question, options, answer index, why] */
  questions?: [string, string[], number, string][];
  tags?: string[];
  cards?: [string, string][];
  /** A lesson saved before Learn became a course (opened as a course of one topic) */
  lesson?: SavedLesson;
  /** The course written for this request (Learn): the roadmap, then each topic's lesson when its turn comes */
  course?: SavedCourse;
  /** A summary written by the AI for this request */
  summary?: SummaryData;
  /** Why generation failed (the page shows this instead of a result) */
  error?: string;
  /** This result's entry in the library, for saving progress */
  libraryId?: string;
}

export function saveRequest(tool: ToolMode, req: StudyRequest) {
  writeJson(requestKey(tool), req, "session");
}

/** What a tool's generator returns: fields to merge into the request, and where the AI ran */
interface GeneratedPatch {
  patch: Partial<StudyRequest>;
  where: Where;
  fellBack: boolean;
}

/** Return null when there's nothing to generate (e.g. the questions were handed over ready-made) */
export type Generator = (req: StudyRequest, prefer: Preference) => Promise<GeneratedPatch> | null;

/** How to ask: the user's "On-device only" setting, then their choice in the composer, then the route Home chose */
export function preferFor(r: StudyRequest): Preference {
  if (loadSettings().deviceOnly || r.ai === "device") return "device-only";
  if (r.ai === "cloud") return "cloud";
  return r.route === "cloud" ? "cloud" : "device";
}

/** Why it ran where it did, once the SDK has said */
function reasonFor(r: StudyRequest, g: GeneratedPatch): string {
  if (g.fellBack) return "Gemini Nano couldn’t finish this one, so Scholia used the cloud.";
  if (g.where === "cloud" && r.route !== "cloud") return "The on-device model wasn’t ready, so Scholia used the cloud.";
  if (g.where === "device") return "";
  return r.reason || "";
}

export const friendly = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/API_NOT_ENABLED|not available in this environment/i.test(m)) return "On-device only is on, and the on-device model isn’t available.";
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(m)) return "The cloud AI is busy right now (quota reached). Try again in a minute.";
  if (/network|fetch|Failed to fetch|offline/i.test(m)) return "Couldn’t reach the cloud AI. Check your connection.";
  return m.length < 160 ? m : "The AI couldn’t write this.";
};

// React runs effects twice in development; share one request per tool + input so it isn't sent twice
const inflight = new Map<string, Promise<StudyRequest>>();

/**
 * What a tool page shows comes from its link:
 *  - /quiz/?id=… opens that saved item from the library (no AI call, it's already written). If it isn't in this
 *    browser's library yet, the page waits for the sync to bring it, and says so if it never does ("missing").
 *  - /quiz/ is a new one: right after Generate, Home has left a `fresh` request in sessionStorage, and `generate`
 *    writes it through Firebase AI Logic (on-device or in the cloud). The result goes into the library and the
 *    URL becomes its link, so reload, back and bookmarks open it again. The hand-off is used once: opening /quiz/
 *    later shows the empty page with your recent quizzes, never an old result.
 * phase: "init" (nothing read yet) -> "loading" -> "ready".
 */
export function useStudyRequest(tool: ToolMode, generate: Generator, id: string | null | undefined) {
  const router = useRouter();
  const [req, setReq] = useState<StudyRequest | null>(null);
  const [phase, setPhase] = useState<"init" | "loading" | "ready">("init");
  const [missing, setMissing] = useState(false);
  const generateRef = useRef(generate);
  /** The library id of what's on screen, so the URL changing to it (after Generate) doesn't load it again */
  const shown = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (id === undefined) return;
    if (id && id === shown.current) return;
    let alive = true;

    // A saved item: from the library, now or when the sync brings it
    if (id) {
      const open = () => {
        const item = findInLibrary(id);
        if (!item || item.type !== tool) return false;
        shown.current = id;
        setReq({ ...item.request, fresh: false, libraryId: id });
        setMissing(false);
        setPhase("ready");
        return true;
      };
      if (open()) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReq(null);
      setPhase("loading");
      const stop = onLibraryChange(() => {
        if (alive && open()) stop();
      });
      // The library is read from this browser at once; give the account sync a moment before saying it's not there
      const t = window.setTimeout(() => {
        if (!alive || shown.current === id) return;
        setMissing(true);
        setPhase("ready");
      }, 2500);
      return () => {
        alive = false;
        stop();
        window.clearTimeout(t);
      };
    }

    // The bare page: only a request that's waiting to be written is shown
    shown.current = undefined;
    const r = readJson<StudyRequest>(requestKey(tool), {}, "session");
    setMissing(false);
    if (!r.fresh) {
      setReq(null);
      setPhase("ready");
      return;
    }
    const t0 = performance.now();
    const secs = () => ((performance.now() - t0) / 1000).toFixed(1);
    const finish = (done: StudyRequest) => {
      if (!alive) return;
      shown.current = done.libraryId;
      setReq(done);
      setPhase("ready");
      if (done.libraryId) router.replace(itemPath(tool, done.libraryId), { scroll: false });
    };

    const key = `${tool}
${r.prompt || ""}
${JSON.stringify(r.options || {})}`;
    let job = inflight.get(key);
    if (!job) {
      const started = hybridConfigured ? generateRef.current(r, preferFor(r)) : null;
      job = (
        started
          ? started.then((g): StudyRequest => {
              const done: StudyRequest = { ...r, ...g.patch, fresh: false, route: g.where, reason: reasonFor(r, g), seconds: secs(), error: undefined };
              return { ...done, libraryId: saveToLibrary(tool, done, g.where) || undefined };
            })
          : // Nothing for the AI to write (handed over ready-made, e.g. a lesson's key terms): saved as it is
            Promise.resolve<StudyRequest>(
              hybridConfigured || r.questions?.length || r.cards?.length
                ? (() => {
                    const done: StudyRequest = { ...r, fresh: false, error: undefined };
                    return { ...done, libraryId: saveToLibrary(tool, done, r.route === "cloud" ? "cloud" : "device") || undefined };
                  })()
                : { ...r, fresh: false, error: "The AI isn’t set up yet (Firebase config is missing)." },
            )
      )
        .catch((e: unknown): StudyRequest => {
          console.error(`[Scholia] ${tool} generation failed`, e);
          return { ...r, fresh: false, seconds: secs(), error: friendly(e) };
        })
        .then((done) => {
          // The hand-off is used up: the result lives in the library (and at its link), an error only on this screen
          remove(requestKey(tool), "session");
          inflight.delete(key);
          return done;
        });
      inflight.set(key, job);
    }
    setReq(r);
    setPhase("loading");
    job.then(finish);
    return () => {
      alive = false;
    };
  }, [tool, id, router]);

  return { req, phase, missing };
}
