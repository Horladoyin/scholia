import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, InferenceSource, type GenerativeModel } from "firebase/ai";
import type { Where } from "@/types";
import { appCheckEnabled, firebaseApp, firebaseConfigured } from "@/lib/firebase";
import { DEVICE_IO } from "@/lib/on-device-ai";
import { rcString } from "@/lib/remote-config";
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
 */
export type Preference = "device" | "cloud" | "device-only";

const MODES: Record<Preference, InferenceMode> = {
  device: InferenceMode.PREFER_ON_DEVICE,
  cloud: InferenceMode.PREFER_IN_CLOUD,
  "device-only": InferenceMode.ONLY_ON_DEVICE,
};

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

// A model keeps its config (system prompt, mode, schema) for its lifetime, so keep one per combination
const models = new Map<string, GenerativeModel>();
const MAX_MODELS = 12;

function model(system: string, prefer: Preference, json?: JsonSchema, images = false): GenerativeModel {
  const cloud = cloudModel();
  const key = `${cloud}\n${prefer}\n${json?.id || ""}\n${images ? "img" : ""}\n${system}`;
  const hit = models.get(key);
  if (hit) return hit;
  const app = firebaseApp();
  if (!app) throw new Error("Firebase isn't configured");
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: appCheckEnabled });
  const m = getGenerativeModel(ai, {
    mode: MODES[prefer],
    onDeviceParams: {
      createOptions: {
        ...(images ? DEVICE_IO_IMAGES : DEVICE_IO),
        ...(system ? { initialPrompts: [{ role: "system", content: [{ type: "text", value: system }] }] } : {}),
      },
      // On-device, the SDK passes only promptOptions to Chrome, so the schema goes here too
      ...(json ? { promptOptions: { responseConstraint: json.schema } } : {}),
    },
    inCloudParams: {
      model: cloud,
      ...(system ? { systemInstruction: system } : {}),
      ...(json ? { generationConfig: { responseMimeType: "application/json", responseJsonSchema: json.schema } } : {}),
    },
  });
  if (models.size >= MAX_MODELS) models.delete(models.keys().next().value as string);
  models.set(key, m);
  return m;
}

export interface GenerateOptions {
  system?: string;
  prefer?: Preference;
  /** Files sent with the prompt: JPEG/PNG images may stay on-device; a PDF sends the request to the cloud */
  files?: FilePart[];
  /** Called with the full text so far while the answer streams in */
  onText?: (text: string) => void;
  signal?: AbortSignal;
}

export interface GenerateResult {
  text: string;
  /** Where the SDK actually ran it */
  where: Where;
}

/** One prompt, streamed. Multi-turn chat isn't supported on-device, so callers fold history into the prompt. */
export async function generate(prompt: string, { system = "", prefer = "device", files = [], onText, signal }: GenerateOptions = {}): Promise<GenerateResult> {
  const images = files.some((f) => f.mimeType.startsWith("image/"));
  const res = await model(system, prefer, undefined, images).generateContentStream(withFiles(prompt, files), signal ? { signal } : undefined);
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
}

export interface JsonResult<T> {
  data: T;
  where: Where;
  /** true when the device was tried first and failed, so the cloud answered */
  fellBack: boolean;
}

/** Parse model JSON, tolerating a ```json fence around it and LaTeX written with single backslashes */
function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(fixTexEscapes(t));
}

/**
 * One structured request: the model must answer with JSON matching `json.schema`.
 * Structured output works on-device and in the cloud. If the device starts but fails (e.g. the answer
 * is too long for Gemini Nano), it's retried once in the cloud unless the user chose "On-device only".
 */
export async function generateJson<T>(prompt: string, json: JsonSchema, { system = "", prefer = "device", signal, files = [] }: Omit<GenerateOptions, "onText"> = {}): Promise<JsonResult<T>> {
  const images = files.some((f) => f.mimeType.startsWith("image/"));
  const ask = (text: string) => withFiles(text, files);
  const once = async (p: Preference, text: string) => {
    const res = await model(system, p, json, images).generateContent(ask(text), signal ? { signal } : undefined);
    const where: Where = res.response.inferenceSource === InferenceSource.ON_DEVICE ? "device" : "cloud";
    return { data: parseJson(res.response.text()) as T, where };
  };
  // The cloud blocks an answer that reads too close to published text ("RECITATION": a law's textbook
  // wording, a famous quote): ask once more, in the model's own words
  const run = async (p: Preference) => {
    try {
      return await once(p, prompt);
    } catch (e) {
      if (signal?.aborted || !/RECITATION/.test(String(e))) throw e;
      console.warn("[Scholia] answer blocked as too close to published text, asking again in its own words");
      return await once(p, `${prompt}\n\nWrite every sentence in your own words. Don't reproduce any textbook, encyclopedia, quotation or other published text word for word: paraphrase definitions and laws, and state each law in your own plain wording.`);
    }
  };
  try {
    return { ...(await run(prefer)), fellBack: false };
  } catch (e) {
    if (prefer !== "device" || signal?.aborted) throw e;
    console.warn("[Scholia] on-device attempt failed, retrying in the cloud", e);
    return { ...(await run("cloud")), fellBack: true };
  }
}
