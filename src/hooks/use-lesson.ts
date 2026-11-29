"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CourseRoadmap, LessonOutline, LessonPart, SavedCourse, Where } from "@/types";
import { useRouter } from "next/navigation";
import { readJson, remove } from "@/lib/storage";
import { itemPath, requestKey } from "@/lib/routes";
import { hybridConfigured } from "@/lib/ai/hybrid";
import { rcNumber } from "@/lib/remote-config";
import { generateCourseRoadmap, generateLessonOutline, generateLessonPart, lessonToCourse, rewriteLessonPart } from "@/lib/ai/lesson";
import { friendly, preferFor, type StudyRequest } from "@/hooks/use-study-request";
import { findInLibrary, onLibraryChange, saveToLibrary, setLibraryProgress, updateLibraryRequest } from "@/lib/library";

/** Remote Config `device_max_stalls` (1–10) */
const maxStalls = () => Math.min(10, Math.max(1, Math.round(rcNumber("device_max_stalls")) || 2));
/** Remote Config `device_course_max_topics` (1–12): a bigger course is written in the cloud when it can be reached */
const deviceCourseMax = () => Math.min(12, Math.max(1, Math.round(rcNumber("device_course_max_topics")) || 2));

/** "offline": waiting for the connection to come back (no on-device model here); written as soon as it does */
export type PartState = "idle" | "writing" | "ready" | "error" | "offline";

/** A topic's lesson: "idle" until its turn, then planned, then its parts written one by one */
export interface TopicRun {
  phase: "idle" | "planning" | "ready" | "error" | "offline";
  outline: LessonOutline | null;
  outlineWhere: Where | null;
  parts: (LessonPart | null)[];
  states: PartState[];
  /** The option picked in each part's check (null = not answered) */
  answers: (number | null)[];
  error: string;
}

export interface LessonState {
  /**
   * The roadmap's phase. "none": nothing to teach (opened directly);
   * "offline": the roadmap can't be written until the connection comes back, then it starts by itself
   */
  phase: "init" | "none" | "missing" | "planning" | "ready" | "error" | "offline";
  input: string;
  roadmap: CourseRoadmap | null;
  roadmapWhere: Where | null;
  topics: TopicRun[];
  /** The topic being studied */
  current: number;
  /** Parts being rewritten ("Explain it another way" / "Go deeper"), keyed "topic:part" */
  rewriting: Record<string, "simpler" | "deeper">;
  /** Error from the last rewrite, keyed "topic:part" */
  partErrors: Record<string, string>;
  /** Why the roadmap couldn't be written */
  error: string;
  offline: boolean;
  seconds: string;
  /** The Home options the course was asked with (level, language) */
  options: Record<string, string>;
  /** What it was made from: "text", "document", "summary"… */
  source: string;
}

const EMPTY: LessonState = {
  phase: "init",
  input: "",
  roadmap: null,
  roadmapWhere: null,
  topics: [],
  current: 0,
  rewriting: {},
  partErrors: {},
  error: "",
  offline: false,
  seconds: "",
  options: {},
  source: "",
};

const IDLE_TOPIC: TopicRun = { phase: "idle", outline: null, outlineWhere: null, parts: [], states: [], answers: [], error: "" };

export const partKey = (t: number, i: number) => `${t}:${i}`;

/** Read in effects and handlers only (navigator doesn't exist during the static build) */
const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

// One roadmap per request, shared by React's development double-mount so it is asked for once
const planning = new Map<string, ReturnType<typeof generateCourseRoadmap>>();

/** The saved course → the topics as they stand (written lessons ready, the rest idle) */
function topicsFrom(c: SavedCourse): TopicRun[] {
  return c.roadmap.topics.map((_, t): TopicRun => {
    const l = c.lessons[t];
    if (!l?.outline?.parts?.length) return { ...IDLE_TOPIC };
    const n = l.outline.parts.length;
    const parts = Array.from({ length: n }, (_, i) => l.parts?.[i] ?? null);
    return {
      phase: "ready",
      outline: l.outline,
      outlineWhere: l.outlineWhere,
      parts,
      states: parts.map((x): PartState => (x ? "ready" : "idle")),
      answers: Array.from({ length: n }, (_, i) => l.answers?.[i] ?? null),
      error: "",
    };
  });
}

type Job = { kind: "plan"; t: number } | { kind: "part"; t: number; i: number };

/**
 * What to write next. The current topic comes first: its plan, then its parts in order. Once it's all
 * written, the next topic is planned and its first part written in the background, so moving on doesn't
 * wait for the AI. Nothing further ahead is written until the learner gets there.
 */
function nextJob(s: LessonState): Job | null {
  const c = s.current;
  for (const t of [c, c + 1]) {
    const tr = s.topics[t];
    if (!tr) return null;
    const ahead = t !== c;
    if (tr.phase === "idle" || tr.phase === "offline") return { kind: "plan", t };
    if (tr.phase !== "ready") return null;
    const i = tr.states.findIndex((x) => x === "idle" || x === "offline");
    if (i >= 0) return !ahead || i === 0 ? { kind: "part", t, i } : null;
    if (!tr.states.every((x) => x === "ready")) return null;
    if (ahead) return null;
  }
  return null;
}

/**
 * Learn: a course. The roadmap is written first, with as many topics as the subject needs. Each topic is a
 * short lesson of parts, planned and written when the learner gets to it (and the next one just ahead).
 * Hybrid: on the device when Gemini Nano is ready (so it keeps going offline), else in the cloud.
 * What's written is saved in the library as it arrives. Like the other tools, the course is picked by its link:
 * /learn/?id=… opens a saved course (and carries on writing it), /learn/ plans the one just asked for on Home,
 * then the URL becomes its link once the roadmap is saved (see useStudyRequest).
 * Without a connection and without the on-device model, writing waits and carries on when it comes back.
 */
export function useLesson(id: string | null | undefined) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  const [state, setState] = useState<LessonState>(EMPTY);
  const live = useRef(state);
  /** The Learn request as saved (with the course so far) */
  const saved = useRef<StudyRequest>({});
  const set = useCallback((next: LessonState) => {
    const s = { ...next, options: saved.current.options || {}, source: saved.current.inputType || "" };
    live.current = s;
    setState(s);
  }, []);
  const update = useCallback((fn: (p: LessonState) => LessonState) => set(fn(live.current)), [set]);
  const setTopic = useCallback(
    (t: number, fn: (x: TopicRun) => TopicRun, extra: Partial<LessonState> = {}) => update((p) => ({ ...p, ...extra, topics: p.topics.map((x, k) => (k === t ? fn(x) : x)) })),
    [update],
  );
  const run = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const writing = useRef(false);
  /**
   * Times Gemini Nano got stuck or ran too long in this course. After two, the rest of the course is written in
   * the cloud (unless the user keeps it on the device), so the learner isn't left waiting on every part.
   */
  const stalls = useRef(0);
  const [stalledOut, setStalledOut] = useState(false);
  /**
   * Where to write what's next, on Hybrid: a short lesson on Gemini Nano; a big course (more topics than
   * device_course_max_topics) in the cloud, like a long document; and everything in the cloud once Nano has got
   * stuck maxStalls() times. Offline, Nano writes it all. The user's own pick (Cloud, On-device) always wins.
   */
  const preferNow = useCallback(() => {
    const p = preferFor(saved.current);
    if (p !== "device" || isOffline()) return p;
    const big = (live.current.roadmap?.topics.length || 0) > deviceCourseMax();
    return big || stalls.current >= maxStalls() ? "cloud" : p;
  }, []);
  const noteStall = useCallback((why: string | undefined) => {
    if (!why) return;
    stalls.current++;
    if (stalls.current === maxStalls() && preferFor(saved.current) === "device") {
      console.info(`[Scholia] Gemini Nano got stuck ${maxStalls()} times (last: ${why}) in this course, so the rest is written in the cloud`);
      setStalledOut(true);
    }
  }, []);

  const persist = useCallback((s: LessonState) => {
    if (!s.roadmap || !s.roadmapWhere) return;
    const course: SavedCourse = {
      roadmap: s.roadmap,
      roadmapWhere: s.roadmapWhere,
      lessons: s.topics.map((x) => (x.outline && x.outlineWhere ? { outline: x.outline, outlineWhere: x.outlineWhere, parts: x.parts, answers: x.answers } : null)),
      current: s.current,
    };
    const r: StudyRequest = {
      ...saved.current,
      fresh: false,
      error: undefined,
      title: s.roadmap.title,
      topic: s.roadmap.topic,
      seconds: s.seconds || saved.current.seconds,
      course,
      lesson: undefined,
    };
    if (!r.libraryId) {
      r.libraryId = saveToLibrary("learn", r, s.roadmapWhere) || undefined;
      // Saved: the hand-off from Home is used up, and the course now has its own link
      if (r.libraryId) {
        remove(requestKey("learn"), "session");
        routerRef.current.replace(itemPath("learn", r.libraryId), { scroll: false });
      }
    } else updateLibraryRequest(r.libraryId, r);
    saved.current = r;
    // Library progress: the share of checks answered across the whole course (a topic not reached counts as 0)
    const n = s.topics.length;
    const share = s.topics.reduce((a, x) => a + (x.outline?.parts.length ? x.answers.filter((v) => v !== null && v !== undefined).length / x.outline.parts.length : 0), 0);
    if (r.libraryId && n) setLibraryProgress(r.libraryId, Math.round((share / n) * 100));
  }, []);

  /** Write what's next (see nextJob), one thing at a time, until nothing is due */
  const pump = useCallback(async () => {
    if (writing.current) return;
    writing.current = true;
    const id = run.current;
    try {
      for (;;) {
        const s = live.current;
        if (!s.roadmap || !mounted.current || id !== run.current) return;
        const job = nextJob(s);
        if (!job) return;
        const { t } = job;
        const o = saved.current.options || {};
        const prefer = preferNow();
        if (job.kind === "plan") {
          setTopic(t, (x) => ({ ...x, phase: "planning", error: "" }));
          try {
            const res = await generateLessonOutline(s.input, o, prefer, undefined, s.roadmap, t);
            if (!mounted.current || id !== run.current) return;
            noteStall(res.stalled);
            const n = res.data.parts.length;
            setTopic(t, () => ({ phase: "ready", outline: res.data, outlineWhere: res.where, parts: Array(n).fill(null), states: Array(n).fill("idle"), answers: Array(n).fill(null), error: "" }));
            persist(live.current);
          } catch (e) {
            if (!mounted.current || id !== run.current) return;
            if (isOffline()) {
              setTopic(t, (x) => ({ ...x, phase: "offline" }), { offline: true });
              return;
            }
            console.error(`[Scholia] topic ${t + 1} plan failed`, e);
            setTopic(t, (x) => ({ ...x, phase: "error", error: friendly(e) }));
            return;
          }
          continue;
        }
        const { i } = job;
        const tr = s.topics[t];
        if (!tr.outline) return;
        setTopic(t, (x) => ({ ...x, states: x.states.map((v, j): PartState => (j === i ? "writing" : v)) }));
        try {
          const part = await generateLessonPart(s.input, tr.outline, i, o, prefer);
          if (!mounted.current || id !== run.current) return;
          noteStall(part.stalled);
          setTopic(t, (x) => ({ ...x, parts: x.parts.map((v, j) => (j === i ? part : v)), states: x.states.map((v, j): PartState => (j === i ? "ready" : v)) }));
          persist(live.current);
        } catch (e) {
          if (!mounted.current || id !== run.current) return;
          if (isOffline()) {
            // No device model and no connection: wait for it (the "online" listener carries on)
            setTopic(t, (x) => ({ ...x, states: x.states.map((v, j): PartState => (j === i || v === "idle" ? "offline" : v)) }), { offline: true });
            return;
          }
          console.error(`[Scholia] topic ${t + 1} part ${i + 1} failed`, e);
          setTopic(t, (x) => ({ ...x, states: x.states.map((v, j): PartState => (j === i ? "error" : v)), error: friendly(e) }));
          return;
        }
      }
    } finally {
      writing.current = false;
    }
  }, [persist, setTopic, preferNow, noteStall]);

  const start = useCallback(
    async (r: StudyRequest) => {
      const id = ++run.current;
      writing.current = false;
      stalls.current = 0;
      setStalledOut(false);
      const input = (r.prompt || "").trim();
      saved.current = { ...r, course: undefined, lesson: undefined, libraryId: undefined };
      if (!input) return;
      if (!hybridConfigured) {
        set({ ...EMPTY, phase: "error", input, error: "The AI isn’t set up yet (Firebase config is missing)." });
        return;
      }
      set({ ...EMPTY, phase: "planning", input, offline: isOffline() });
      const t0 = performance.now();
      try {
        const key = [JSON.stringify(r.options || {}), input].join("\n");
        let job = planning.get(key);
        if (!job) {
          // The plan shapes the whole course, so on Hybrid the cloud writes it when it can be reached (one quick call);
          // Gemini Nano plans only offline
          const p = preferFor(r);
          job = generateCourseRoadmap(input, r.options || {}, p === "device" && !isOffline() ? "cloud" : p);
          planning.set(key, job);
          const forget = () => planning.delete(key);
          job.then(forget, forget);
        }
        const res = await job;
        if (!mounted.current || id !== run.current) return;
        noteStall(res.stalled);
        const next: LessonState = {
          ...EMPTY,
          phase: "ready",
          input,
          roadmap: res.data,
          roadmapWhere: res.where,
          topics: res.data.topics.map(() => ({ ...IDLE_TOPIC })),
          current: 0,
          offline: isOffline(),
          // The time the roadmap that's shown took, not a failed on-device try before it
          seconds: ((res.ms ?? performance.now() - t0) / 1000).toFixed(1),
        };
        set(next);
        persist(next);
        void pump();
      } catch (e) {
        if (!mounted.current || id !== run.current) return;
        if (isOffline()) {
          update((p) => ({ ...p, phase: "offline", offline: true, error: "" }));
          return;
        }
        console.error("[Scholia] course plan failed", e);
        const error = friendly(e);
        remove(requestKey("learn"), "session");
        update((p) => ({ ...p, phase: "error", error }));
      }
    },
    [persist, pump, set, update, noteStall],
  );

  // Open what the link names: a saved course (?id=…), or on the bare page the one just asked for on Home
  useEffect(() => {
    if (id === undefined) return;
    // The URL just became the link of the course on screen (after its roadmap was saved): nothing to open
    if (id && id === saved.current.libraryId) return;
    // Something else is opening: stop writing the one before
    run.current++;
    writing.current = false;

    const show = (r: StudyRequest) => {
      const c = r.course?.roadmap?.topics?.length ? r.course : r.lesson?.outline?.parts?.length ? lessonToCourse(r.lesson) : null;
      if (!c) return false;
      saved.current = r;
      stalls.current = 0;
      setStalledOut(false);
      set({
        ...EMPTY,
        phase: "ready",
        input: (r.prompt || "").trim(),
        roadmap: c.roadmap,
        roadmapWhere: c.roadmapWhere,
        topics: topicsFrom(c),
        current: Math.min(Math.max(0, c.current || 0), c.roadmap.topics.length - 1),
        offline: isOffline(),
        seconds: r.seconds || "",
      });
      void pump();
      return true;
    };

    if (id) {
      let alive = true;
      const open = () => {
        const item = findInLibrary(id);
        return !!item && item.type === "learn" && show({ ...item.request, fresh: false, libraryId: id });
      };
      if (open()) return;
      saved.current = {};
      set({ ...EMPTY, phase: "init" });
      // Not in this browser yet: the account sync may bring it; say so if it doesn't
      const stop = onLibraryChange(() => {
        if (alive && open()) stop();
      });
      const t = window.setTimeout(() => {
        if (alive && saved.current.libraryId !== id) set({ ...EMPTY, phase: "missing" });
      }, 2500);
      return () => {
        alive = false;
        stop();
        window.clearTimeout(t);
      };
    }

    // The bare page: only a request waiting to be written is shown, never an old course
    const r = readJson<StudyRequest>(requestKey("learn"), {}, "session");
    if (!r.fresh || !(r.prompt || "").trim()) {
      saved.current = {};
      set({ ...EMPTY, phase: "none" });
      return;
    }
    void start(r);
  }, [id, set, start, pump]);

  // Follow the connection: when it comes back, plan the course or write what was waiting for it
  useEffect(() => {
    const onOffline = () => update((p) => ({ ...p, offline: true }));
    const onOnline = () => {
      const s = live.current;
      update((p) => ({ ...p, offline: false }));
      if (s.phase === "offline") {
        void start(saved.current);
        return;
      }
      if (s.topics.some((x) => x.phase === "offline" || x.states.includes("offline"))) void pump();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [start, update, pump]);

  /** Try again: the whole course, or what failed in the current topic */
  const retry = useCallback(() => {
    const s = live.current;
    if (!s.roadmap) {
      void start({ ...saved.current, fresh: true });
      return;
    }
    setTopic(s.current, (x) => ({ ...x, error: "", phase: x.phase === "error" ? "idle" : x.phase, states: x.states.map((v): PartState => (v === "error" ? "idle" : v)) }));
    void pump();
  }, [start, setTopic, pump]);

  /** Open a topic: it becomes the current one and is written if it isn't yet */
  const goTo = useCallback(
    (t: number) => {
      const s = live.current;
      if (!s.roadmap || t < 0 || t >= s.topics.length || t === s.current) return;
      // A topic that failed while written ahead gets a fresh try when it's opened
      const next = { ...s, current: t, topics: s.topics.map((x, k) => (k === t && x.phase === "error" ? { ...x, phase: "idle" as const, error: "" } : x)) };
      set(next);
      persist(next);
      void pump();
    },
    [persist, pump, set],
  );

  const answer = useCallback(
    (i: number, option: number) => {
      const t = live.current.current;
      setTopic(t, (x) => ({ ...x, answers: x.answers.map((a, j) => (j === i ? option : a)) }));
      persist(live.current);
    },
    [persist, setTopic],
  );

  /** "Explain it another way" replaces the part (and its check); "Go deeper" adds blocks under it */
  const rewrite = useCallback(
    async (i: number, how: "simpler" | "deeper") => {
      const s = live.current;
      const t = s.current;
      const tr = s.topics[t];
      const part = tr?.parts[i];
      const key = partKey(t, i);
      if (!tr?.outline || !part || s.rewriting[key]) return;
      update((p) => ({ ...p, rewriting: { ...p.rewriting, [key]: how }, partErrors: { ...p.partErrors, [key]: "" } }));
      const id = run.current;
      const done = (p: LessonState) => {
        const { [key]: _done, ...rest } = p.rewriting;
        void _done;
        return rest;
      };
      try {
        const res = await rewriteLessonPart(tr.outline, i, part, how, saved.current.options || {}, preferNow());
        if (!mounted.current || id !== run.current) return;
        const old = live.current.topics[t]?.parts[i];
        if (!old) return;
        const fresh: LessonPart =
          how === "simpler" ? { ...old, blocks: res.blocks, check: res.check || old.check, where: res.where, simpler: true } : { ...old, blocks: [...old.blocks, ...res.blocks] };
        setTopic(
          t,
          (x) => ({
            ...x,
            parts: x.parts.map((v, j) => (j === i ? fresh : v)),
            // A new explanation comes with a new check, so the old answer no longer counts
            answers: how === "simpler" && res.check ? x.answers.map((a, j) => (j === i ? null : a)) : x.answers,
          }),
          { rewriting: done(live.current) },
        );
        persist(live.current);
      } catch (e) {
        if (!mounted.current || id !== run.current) return;
        console.error(`[Scholia] topic ${t + 1} part ${i + 1} rewrite failed`, e);
        const msg = isOffline() ? "You’re offline and the on-device model isn’t ready, so this has to wait for a connection." : friendly(e);
        update((p) => ({ ...p, rewriting: done(p), partErrors: { ...p.partErrors, [key]: msg } }));
      }
    },
    [persist, setTopic, update, preferNow],
  );

  // Why the course is written where it is, when that isn't the user's own pick
  const hybrid = preferFor(saved.current) === "device" && !state.offline;
  const topicCount = state.roadmap?.topics.length || 0;
  const routeNote = !hybrid
    ? ""
    : topicCount > deviceCourseMax()
      ? `This course has ${topicCount} topics, so Scholia writes it in the cloud. Gemini Nano writes short lessons on your device.`
      : stalledOut
        ? "Gemini Nano got stuck on this course, so Scholia writes the rest of it in the cloud."
        : "";

  return { ...state, routeNote, retry, answer, rewrite, goTo };
}
