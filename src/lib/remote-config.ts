import { fetchAndActivate, getRemoteConfig, getValue, activate, onConfigUpdate, isSupported, type RemoteConfig } from "firebase/remote-config";
import { firebaseApp } from "@/lib/firebase";

/**
 * Firebase Remote Config: the cloud model and the lesson length, so they can be changed from the console
 * without a new build.
 * The defaults below are what the app uses until (or unless) the console says otherwise, so it works offline
 * and before the first fetch. The template published to the project is scholia/remoteconfig.template.json.
 * Real-time updates apply at once: values are read when they're next used.
 */

const RC_DEFAULTS = {
  /** Cloud model for the hybrid tools (Learn, Summary, Quiz, Flashcards) when the device can't answer */
  hybrid_cloud_model: process.env.NEXT_PUBLIC_GEMINI_MODEL || "gemini-3.5-flash-lite",
  /** Most parts one topic of a Learn course is planned with (2 to 6); fewer parts = fewer AI calls per topic */
  lesson_max_parts: "4",
  /** Most topics a Learn course's roadmap can have (4 to 20); a bigger subject groups neighbouring members, never drops them */
  course_max_topics: "12",
  /** Longest Gemini Nano may take on one lesson part before the cloud writes it (seconds; plans get two thirds) */
  device_time_limit_s: "90",
  /** Times Gemini Nano may get stuck in one Learn course before the rest of it is written in the cloud */
  device_max_stalls: "2",
  /** The biggest course (in topics) Gemini Nano writes when the cloud can be reached; a bigger one is written in the cloud */
  device_course_max_topics: "2",
  /** The most material (characters) Gemini Nano gets; a longer document goes to the cloud, which reads all of it */
  device_max_input_chars: "6000",
  /** Gemini TTS model for the speaker buttons (cloud only) */
  tts_model: "gemini-3.1-flash-tts-preview",
} as const;

export type RcKey = keyof typeof RC_DEFAULTS;

let rc: RemoteConfig | null = null;
let started = false;

/** Fetch the console's values once per visit and keep listening for changes. Safe to call more than once. */
export function startRemoteConfig() {
  if (started || typeof window === "undefined") return;
  started = true;
  const app = firebaseApp();
  if (!app) return;
  void (async () => {
    try {
      // Remote Config needs IndexedDB (missing in some private windows); the defaults are used then
      if (!(await isSupported())) return;
      const c = getRemoteConfig(app);
      c.settings.minimumFetchIntervalMillis = process.env.NODE_ENV === "development" ? 60_000 : 30 * 60_000;
      c.defaultConfig = { ...RC_DEFAULTS };
      rc = c;
      await fetchAndActivate(c);
      // Real-time: a change published in the console reaches open tabs without a reload
      onConfigUpdate(c, {
        next: () => void activate(c),
        error: (e) => console.warn("[Scholia] Remote Config updates stopped", e),
        complete: () => {},
      });
    } catch (e) {
      console.warn("[Scholia] Remote Config couldn’t be fetched; using the defaults", e);
    }
  })();
}

/** A string value: from the console once fetched, else the in-app default */
export function rcString(key: RcKey): string {
  if (rc) {
    const v = getValue(rc, key).asString().trim();
    if (v) return v;
  }
  return RC_DEFAULTS[key];
}

export function rcNumber(key: RcKey): number {
  const n = Number(rcString(key));
  return Number.isFinite(n) ? n : Number(RC_DEFAULTS[key]);
}
