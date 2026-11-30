import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, InferenceSource, type GenerativeModel, type LanguageModelPromptOptions } from "firebase/ai";
import type { Where } from "@/types";
import { appCheckEnabled, firebaseApp, firebaseConfigured } from "@/lib/firebase";
import { DEVICE_IO, deviceModelAvailability } from "@/lib/on-device-ai";
import { rcNumber, rcString } from "@/lib/remote-config";
import { fixTexEscapes } from "@/lib/tex-escape";

/**
 * Hybrid inference through Firebase AI Logic.
 * The SDK runs a prompt on Chrome's built-in Gemini Nano when it's ready and falls back to a
 * Gemini model in the cloud otherwise, so the app never calls the Prompt API itself.
 * https://firebase.google.com/docs/ai-logic/hybrid/web/get-started
 */

/** Cloud model used when the device can't answer (Remote Config `hybrid_cloud_model`; default from NEXT_PUBLIC_GEMINI_MODEL) */
const cloudModel = () => rcString("hybrid_cloud_model");

/**
 * How to run a request:
 *  - "device": on-device first, cloud if the device can't (PREFER_ON_DEVICE)
 *  - "cloud": cloud first, on-device if the cloud can't be reached (PREFER_IN_CLOUD)
 *  - "device-only": never leave the device (ONLY_ON_DEVICE; the "On-device only" setting)
 *  - "cloud-only": only the cloud (ONLY_IN_CLOUD): a long document, and the cloud
 *    writing what Nano couldn't. No quiet slip back to the device.
 */
export type Preference = "device" | "cloud" | "device-only" | "cloud-only";
type Mode = Preference;

const MODES: Record<Mode, InferenceMode> = {
  device: InferenceMode.PREFER_ON_DEVICE,
  cloud: InferenceMode.PREFER_IN_CLOUD,
  "device-only": InferenceMode.ONLY_ON_DEVICE,
  "cloud-only": InferenceMode.ONLY_IN_CLOUD,
};

/**
 * The most material Gemini Nano gets (Remote Config `device_max_input_chars`, 2000–20000). Its context window is
 * small (about 9,000 tokens on a mid-range GPU), and a long prompt is slow to start. Anything longer is a long
 * document: the cloud reads all of it, and the device only when it has to (offline, or On-device only), trimmed.
 */
export const deviceMaxChars = () => Math.min(20000, Math.max(2000, Math.round(rcNumber("device_max_input_chars")) || 6000));
/** The most material the cloud gets (the same cap a file is read to) */
export const CLOUD_MAX_CHARS = 30000;

/** Can real AI run here? False until the Firebase project config is set. */
export const hybridConfigured = firebaseConfigured;

/** A JSON Schema for structured output, with a stable id so models can be reused */
export interface JsonSchema {
  id: string;
  schema: Record<string, unknown>;
}

/** A file sent with a prompt (base64). JPEG/PNG images can run on-device; the SDK sends anything else (PDF) to the cloud. */
export interface FilePart {
  name: string;
  mimeType: string;
  data: string;
}

const withFiles = (text: string, files: FilePart[]) => (files.length ? [text, ...files.map((f) => ({ type: "inlineData" as const, inlineData: { mimeType: f.mimeType, data: f.data } }))] : text);

// Gemini Nano takes images only when the session is opened for them, so those requests get their own session
const DEVICE_IO_IMAGES = { ...DEVICE_IO, expectedInputs: [...DEVICE_IO.expectedInputs, { type: "image" as const }] };

/**
 * One feature, two prompts: Gemini Nano gets a short prompt it can follow quickly, the cloud model the full one.
 * The SDK takes a system prompt for each side (onDeviceParams.createOptions.initialPrompts and
 * inCloudParams.systemInstruction); the request text and the schema are picked per side here.
 */
export type PerSide<T = string> = T | { device: T; cloud: T };
const isPair = <T,>(v: PerSide<T>): v is { device: T; cloud: T } => typeof v === "object" && v !== null && "device" in v && "cloud" in v;
const pick = <T,>(v: PerSide<T>, side: "device" | "cloud"): T => (isPair(v) ? v[side] : v);

// A model keeps its config (system prompt, mode, schema) for its lifetime, so keep one per combination
const models = new Map<string, GenerativeModel>();
const MAX_MODELS = 12;

/**
 * `deviceSignal`: a stop button for Gemini Nano. The SDK doesn't pass a request's signal on to Chrome, so a
 * runaway answer would run to Chrome's output limit (minutes). Chrome reads `signal` from the prompt options,
 * so a model made with one can be stopped; it's made fresh for each request, never cached.
 */
function model(system: string, prefer: Mode, json?: JsonSchema, images = false, deviceSignal?: AbortSignal): GenerativeModel {
  const cloud = cloudModel();
  const key = `${cloud}\n${prefer}\n${json?.id || ""}\n${images ? "img" : ""}\n${system}`;
  const hit = deviceSignal ? undefined : models.get(key);
  if (hit) return hit;
  const app = firebaseApp();
  if (!app) throw new Error("Firebase isn't configured");
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: appCheckEnabled });
  // On-device, the SDK passes only promptOptions to Chrome, so the schema goes here too
  const promptOptions = { ...(json ? { responseConstraint: json.schema } : {}), ...(deviceSignal ? { signal: deviceSignal } : {}) } as LanguageModelPromptOptions;
  const m = getGenerativeModel(ai, {
    mode: MODES[prefer],
    onDeviceParams: {
      createOptions: {
        ...(images ? DEVICE_IO_IMAGES : DEVICE_IO),
        ...(system ? { initialPrompts: [{ role: "system", content: [{ type: "text", value: system }] }] } : {}),
      },
      ...(json || deviceSignal ? { promptOptions } : {}),
    },
    inCloudParams: {
      model: cloud,
      ...(system ? { systemInstruction: system } : {}),
      ...(json ? { generationConfig: { responseMimeType: "application/json", responseJsonSchema: json.schema } } : {}),
    },
  });
  if (deviceSignal) return m;
  if (models.size >= MAX_MODELS) models.delete(models.keys().next().value as string);
  models.set(key, m);
  return m;
}

export interface GenerateOptions {
  system?: PerSide;
  prefer?: Preference;
  /** Files sent with the prompt: JPEG/PNG images may stay on-device; a PDF sends the request to the cloud */
  files?: FilePart[];
  /** Called with the full text so far while the answer streams in */
  onText?: (text: string) => void;
  signal?: AbortSignal;
  /** Longest Gemini Nano may take before the cloud takes over (ms) */
  deviceLimitMs?: number;
}

export interface GenerateResult {
  text: string;
  /** Where the SDK actually ran it */
  where: Where;
  /** true when the device was tried first and failed, so the cloud answered */
  fellBack?: boolean;
}

// ---------- the stuck-writing guard ----------

/** Gemini Nano stopped before finishing: it got stuck, stalled or ran out of time */
export class DeviceStall extends Error {
  constructor(
    readonly reason: string,
    readonly tail: string,
  ) {
    super(`Gemini Nano ${reason}`);
    this.name = "DeviceStall";
  }
}

/**
 * A runaway answer, or "". Held to a JSON schema, Gemini Nano sometimes writes itself into a spot where only
 * blank space is allowed and writes "\n  " until Chrome cuts it off; or it loops on the same few words.
 */
export function runaway(text: string): string {
  if ((/\s*$/.exec(text)?.[0].length || 0) >= 120) return "got stuck writing blank space";
  if (text.length < 300) return "";
  const tail = text.slice(-240);
  for (let p = 1; p <= 60; p++) {
    let k = p;
    while (k < tail.length && tail[k] === tail[k - p]) k++;
    if (k === tail.length) return "got stuck repeating itself";
  }
  return "";
}

/** No real progress (only blank space, or nothing) for this long means Nano has stalled */
const IDLE_MS = 30000;
/** Remote Config `device_time_limit_s` (20–300) */
export const deviceLimitMs = (share = 1) => Math.round(Math.min(300, Math.max(20, rcNumber("device_time_limit_s") || 90)) * 1000 * share);

/** No connection: the cloud can't take over, so Gemini Nano gets more time and a second go instead */
const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
/** How patient to be with Gemini Nano: offline there's nothing to hand over to, so wait longer */
const patience = (limitMs?: number) => (offline() ? { idleMs: 90000, limitMs: 300000 } : { idleMs: IDLE_MS, limitMs });

/** Is Gemini Nano ready, and can it take these files (JPEG/PNG only)? */
async function deviceUsable(files: FilePart[]): Promise<boolean> {
  if (files.some((f) => f.mimeType !== "image/jpeg" && f.mimeType !== "image/png")) return false;
  return (await deviceModelAvailability()) === "available";
}

/**
 * One request on Gemini Nano, streamed and watched. Stops it (and throws DeviceStall) when it gets stuck, makes
 * no progress for IDLE_MS, or runs past `limitMs`, so the cloud can take over in seconds instead of minutes.
 */
async function onDevice(make: (signal: AbortSignal) => GenerativeModel, request: Parameters<GenerativeModel["generateContentStream"]>[0], { signal, onText, limitMs = deviceLimitMs(), idleMs = IDLE_MS }: { signal?: AbortSignal; onText?: (t: string) => void; limitMs?: number; idleMs?: number }): Promise<GenerateResult> {
  const ac = new AbortController();
  const stop = () => ac.abort();
  signal?.addEventListener("abort", stop, { once: true });
  let reason = "";
  let text = "";
  let source: InferenceSource | undefined;
  const t0 = performance.now();
  let lastReal = t0;
  const watch = window.setInterval(() => {
    const now = performance.now();
    if (now - t0 > limitMs) reason = `took longer than ${Math.round(limitMs / 1000)}s`;
    else if (now - lastReal > idleMs) reason = text.trim() ? "stopped making progress" : `hadn't started after ${idleMs / 1000}s`;
    if (reason) ac.abort();
  }, 1000);
  try {
    const res = await make(ac.signal).generateContentStream(request, { signal: ac.signal });
    // Stopping Nano rejects the SDK's own copy of the answer too; it's not needed
    res.response.catch(() => {});
    for await (const chunk of res.stream) {
      source = chunk.inferenceSource ?? source;
      const t = chunk.text();
      if (!t) continue;
      text = text && t.startsWith(text) ? t : text + t;
      if (/\S/.test(t)) lastReal = performance.now();
      reason = reason || runaway(text);
      if (reason) {
        ac.abort();
        break;
      }
      onText?.(text);
    }
  } catch (e) {
    if (!reason || signal?.aborted) throw e;
  } finally {
    window.clearInterval(watch);
    signal?.removeEventListener("abort", stop);
  }
  if (signal?.aborted) throw new DOMException("The request was stopped.", "AbortError");
  if (reason) throw new DeviceStall(reason, text.slice(-160));
  return { text, where: source === InferenceSource.ON_DEVICE ? "device" : "cloud" };
}

const stallNote = (e: unknown) => (e instanceof DeviceStall ? `${e.message} (it ended with ${JSON.stringify(e.tail.slice(-80))})` : e);

/** One prompt, streamed. Multi-turn chat isn't supported on-device, so callers fold history into the prompt. */
export async function generate(prompt: PerSide, { system = "", prefer = "device", files = [], onText, signal, deviceLimitMs }: GenerateOptions = {}): Promise<GenerateResult> {
  const images = files.some((f) => f.mimeType.startsWith("image/"));
  const inCloud = async (mode: Mode = "cloud"): Promise<GenerateResult> => {
    const res = await model(pick(system, "cloud"), mode, undefined, images).generateContentStream(withFiles(pick(prompt, "cloud"), files), signal ? { signal } : undefined);
    let text = "";
    let source: InferenceSource | undefined;
    for await (const chunk of res.stream) {
      source = chunk.inferenceSource ?? source;
      const t = chunk.text();
      if (!t) continue;
      // Chunks are new text; guard against a source that resends the whole answer
      text = text && t.startsWith(text) ? t : text + t;
      onText?.(text);
    }
    const final = await res.response;
    source = final.inferenceSource ?? source;
    if (!text) text = final.text();
    return { text, where: source === InferenceSource.ON_DEVICE ? "device" : "cloud" };
  };
  if (prefer === "cloud" || prefer === "cloud-only" || !(prefer === "device-only" || (await deviceUsable(files)))) {
    // ONLY_IN_CLOUD: if the cloud can't answer, the SDK's own fallback would run the cloud prompt on Gemini Nano
    // unwatched (minutes when it gets stuck), so the fallback is done here, watched, with the device prompt
    try {
      return await inCloud("cloud-only");
    } catch (e) {
      if (signal?.aborted || prefer === "cloud-only" || !(await deviceUsable(files))) throw e;
      console.warn("[Scholia] the cloud couldn't answer, answering on the device:", e);
      onText?.("");
      return onDevice((sig) => model(pick(system, "device"), "device", undefined, images, sig), withFiles(pick(prompt, "device"), files), { signal, onText, ...patience(deviceLimitMs) });
    }
  }
  const onNano = () => onDevice((sig) => model(pick(system, "device"), prefer, undefined, images, sig), withFiles(pick(prompt, "device"), files), { signal, onText, ...patience(deviceLimitMs) });
  try {
    return await onNano();
  } catch (e) {
    if (signal?.aborted) throw e;
    // Offline the cloud can't take over: a stuck answer gets one more go on the device
    if (offline() && e instanceof DeviceStall) {
      console.warn("[Scholia] offline, so trying once more on the device:", stallNote(e));
      onText?.("");
      return await onNano();
    }
    if (prefer !== "device") throw e;
    console.warn("[Scholia] on-device attempt failed, answering in the cloud:", stallNote(e));
    onText?.("");
    return { ...(await inCloud("cloud-only")), fellBack: true };
  }
}

export interface JsonResult<T> {
  data: T;
  where: Where;
  /** true when the device was tried first and failed, so the cloud answered */
  fellBack: boolean;
  /** How long the answer that was used took (ms), not counting a failed on-device try */
  ms: number;
  /** Why Gemini Nano was stopped, when it was */
  stalled?: string;
}

/** Parse model JSON, tolerating a ```json fence around it and LaTeX written with single backslashes */
function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(fixTexEscapes(t));
}

/**
 * One structured request: the model must answer with JSON matching the schema.
 * Gemini Nano runs it first (watched, see onDevice) with its own short prompt and schema when given; if it
 * fails, gets stuck or is too slow, the cloud writes it with the full prompt, unless the user chose
 * "On-device only": then Nano gets one more go.
 */
export async function generateJson<T>(prompt: PerSide, json: PerSide<JsonSchema>, { system = "", prefer = "device", signal, files = [], deviceLimitMs }: Omit<GenerateOptions, "onText"> = {}): Promise<JsonResult<T>> {
  const images = files.some((f) => f.mimeType.startsWith("image/"));
  const inCloud = async (text: string, mode: Mode) => {
    const res = await model(pick(system, "cloud"), mode, pick(json, "cloud"), images).generateContent(withFiles(text, files), signal ? { signal } : undefined);
    const where: Where = res.response.inferenceSource === InferenceSource.ON_DEVICE ? "device" : "cloud";
    return { data: parseJson(res.response.text()) as T, where };
  };
  const device = async (p: Preference) => {
    const res = await onDevice((sig) => model(pick(system, "device"), p, pick(json, "device"), images, sig), withFiles(pick(prompt, "device"), files), { signal, ...patience(deviceLimitMs) });
    return { data: parseJson(res.text) as T, where: res.where };
  };
  // The cloud blocks an answer that reads too close to published text ("RECITATION": a law's textbook
  // wording, a famous quote): ask once more, in the model's own words
  const cloud = async (mode: Mode = "cloud") => {
    const text = pick(prompt, "cloud");
    try {
      return await inCloud(text, mode);
    } catch (e) {
      if (signal?.aborted || !/RECITATION/.test(String(e))) throw e;
      console.warn("[Scholia] answer blocked as too close to published text, asking again in its own words");
      return await inCloud(`${text}\n\nWrite every sentence in your own words. Don't reproduce any textbook, encyclopedia, quotation or other published text word for word: paraphrase definitions and laws, and state each law in your own plain wording.`, mode);
    }
  };
  const t0 = performance.now();
  const since = (t: number) => Math.round(performance.now() - t);
  if (prefer === "cloud" || prefer === "cloud-only" || (prefer === "device" && !(await deviceUsable(files)))) {
    // ONLY_IN_CLOUD: if the cloud can't answer, the SDK's own fallback would run the cloud prompt on Gemini Nano
    // unwatched (minutes when it gets stuck), so the fallback is done here, watched, with the device prompt
    try {
      return { ...(await cloud("cloud-only")), fellBack: false, ms: since(t0) };
    } catch (e) {
      if (signal?.aborted || prefer === "cloud-only" || !(await deviceUsable(files))) throw e;
      console.warn("[Scholia] the cloud couldn't answer, writing it on the device:", e);
      const t1 = performance.now();
      return { ...(await device("device")), fellBack: false, ms: since(t1) };
    }
  }
  try {
    return { ...(await device(prefer)), fellBack: false, ms: since(t0) };
  } catch (e) {
    if (signal?.aborted) throw e;
    const stalled = e instanceof DeviceStall ? e.reason : undefined;
    if (prefer === "device-only" || offline()) {
      // Never leaves the device (On-device only, or no connection): a stuck answer gets one more go, a real error doesn't
      if (!stalled) throw e;
      console.warn("[Scholia] on-device answer failed, trying once more on the device:", stallNote(e));
      const t1 = performance.now();
      return { ...(await device(prefer)), fellBack: false, ms: since(t1), stalled };
    }
    console.warn("[Scholia] on-device attempt failed, writing it in the cloud:", stallNote(e));
    const t1 = performance.now();
    return { ...(await cloud("cloud-only")), fellBack: true, ms: since(t1), stalled };
  }
}
