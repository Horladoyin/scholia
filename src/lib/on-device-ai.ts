/**
 * Chrome's built-in model (Gemini Nano) for the status UI: is it here, and download it on request.
 * Prompts never go through here: Firebase AI Logic (src/lib/ai/hybrid.ts) runs them and decides
 * between the device and the cloud, but it doesn't say *why* the device can't, so we ask Chrome.
 * https://developer.chrome.com/docs/ai/get-started
 */

/** Languages Gemini Nano reads and writes (Home sends any other output language to the cloud) */
const DEVICE_LANGUAGES = ["en", "es", "ja"];

/** Same inputs/outputs the hybrid model asks for, so the answer here matches what the SDK will see */
export const DEVICE_IO = {
  expectedInputs: [{ type: "text" as const, languages: DEVICE_LANGUAGES }],
  expectedOutputs: [{ type: "text" as const, languages: DEVICE_LANGUAGES }],
};

type IoOptions = typeof DEVICE_IO;

interface LanguageModelSession {
  prompt?: (input: string, options?: { signal?: AbortSignal }) => Promise<string>;
  destroy?: () => void;
}

interface LanguageModelApi {
  availability(options?: IoOptions): Promise<string>;
  create(options?: IoOptions & { monitor?: (m: EventTarget) => void; signal?: AbortSignal }): Promise<LanguageModelSession>;
}

function languageModel(): LanguageModelApi | null {
  if (typeof window === "undefined") return null;
  const lm = (window as unknown as { LanguageModel?: LanguageModelApi }).LanguageModel;
  return lm && typeof lm.availability === "function" ? lm : null;
}

/**
 * - "unsupported": this browser has no Prompt API (not desktop Chrome 139+, or it's turned off)
 * - "unavailable": the API is there, but this device can't run the model (hardware, disk, policy)
 * - "downloadable" | "downloading" | "available": Chrome's own states
 */
export async function deviceModelAvailability(): Promise<string> {
  const lm = languageModel();
  if (!lm) return "unsupported";
  try {
    return await lm.availability(DEVICE_IO);
  } catch {
    return "unavailable";
  }
}

/**
 * Download Gemini Nano. Call it from a click: Chrome needs a user gesture to start the download.
 * progress is 0–1. Resolves when the model is ready.
 */
export async function downloadDeviceModel(onProgress?: (progress: number) => void): Promise<void> {
  const lm = languageModel();
  if (!lm) throw new Error("This browser doesn’t have built-in AI");
  const session = await lm.create({
    ...DEVICE_IO,
    monitor(m) {
      m.addEventListener("downloadprogress", (e) => onProgress?.((e as unknown as { loaded: number }).loaded));
    },
  });
  session.destroy?.();
}

/** The first Chrome release that gives web pages the Prompt API (https://developer.chrome.com/docs/ai/prompt-api) */
export const MIN_CHROME = 148;

export interface BrowserInfo {
  /** Google Chrome (not Edge, Opera, Brave… which carry a "Chromium" brand too) */
  chrome: boolean;
  /** Chrome's major version, 0 when unknown */
  version: number;
  /** A phone or tablet: the model only runs on computers */
  mobile: boolean;
  /** "Windows", "macOS", "Linux", "Chrome OS", "Android"… or "" */
  os: string;
  /** The page can reach the Prompt API */
  promptApi: boolean;
}

interface UaData {
  brands?: { brand: string; version: string }[];
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{ platformVersion?: string }>;
}

/** pass / fail when the page can tell, unknown when only Chrome can (websites can't see disk space or graphics memory) */
export type CheckResult = "pass" | "fail" | "unknown";

export interface ComputerInfo {
  /** "Windows 11", "macOS 14", "Linux"… */
  os: { label: string; ok: CheckResult };
  /** Logical CPU cores, 0 when hidden */
  cores: number;
  /** navigator.deviceMemory: rounded, and Chrome never reports more than 8 (GB), so 8 means "8 or more"; null when hidden */
  ramGb: number | null;
  /** The graphics card's name, for looking up its memory; "" when hidden */
  gpu: string;
}

/**
 * The parts of the model's hardware needs a web page is allowed to read, so the setup steps can tick what they can
 * and say plainly which ones only Chrome itself can check (chrome://on-device-internals).
 * Read here, never sent anywhere.
 */
export async function computerInfo(): Promise<ComputerInfo> {
  const nav = navigator as Navigator & { userAgentData?: UaData; deviceMemory?: number };
  const platform = browserInfo().os;
  let version = "";
  try {
    version = (await nav.userAgentData?.getHighEntropyValues?.(["platformVersion"]))?.platformVersion ?? "";
  } catch {
    // hint refused: fall back to the platform alone
  }
  const major = parseInt(version, 10);
  const known = version !== "" && !Number.isNaN(major);

  let os: ComputerInfo["os"];
  if (platform === "Windows")
    // Client Hints report Windows 11 as platformVersion 13+, Windows 10 as 1–10, Windows 7/8 as 0
    os = !known ? { label: "Windows", ok: "pass" } : major >= 13 ? { label: "Windows 11", ok: "pass" } : major >= 1 ? { label: "Windows 10", ok: "pass" } : { label: "an older Windows", ok: "fail" };
  else if (platform === "macOS") os = !known ? { label: "macOS", ok: "unknown" } : { label: `macOS ${major}`, ok: major >= 13 ? "pass" : "fail" };
  else if (platform === "Linux") os = { label: "Linux", ok: "pass" };
  else if (platform === "Chrome OS") os = { label: "a Chromebook", ok: "unknown" };
  else os = { label: platform || "this system", ok: "fail" };

  return { os, cores: navigator.hardwareConcurrency || 0, ramGb: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null, gpu: gpuName() };
}

/** "Intel(R) UHD Graphics 620" out of WebGL's "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 …)" */
function gpuName(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const raw: string = (ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    const angle = raw.match(/^ANGLE \([^,]+,\s*(.+?)(?:\s*\(0x[0-9a-f]+\))?(?:\s+(?:Direct3D|OpenGL|Metal|Vulkan).*)?,[^,]*\)$/i);
    const name = (angle ? angle[1] : raw).replace(/^ANGLE \w+ Renderer:\s*/i, "").trim();
    return /swiftshader|llvmpipe|software/i.test(name) ? "" : name;
  } catch {
    return "";
  }
}

/** What this browser is, from User-Agent Client Hints where there are any (Chromium), else the UA string */
export function browserInfo(): BrowserInfo {
  const nav = navigator as Navigator & { userAgentData?: UaData };
  const ua = navigator.userAgent;
  const d = nav.userAgentData;
  const chromeBrand = d?.brands?.find((b) => b.brand === "Google Chrome");
  const version = chromeBrand ? parseInt(chromeBrand.version, 10) || 0 : 0;
  return {
    chrome: !!chromeBrand,
    version,
    mobile: d?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(ua),
    os: d?.platform || (/Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "Chrome OS" : /Linux/.test(ua) ? "Linux" : ""),
    promptApi: !!languageModel(),
  };
}

/**
 * One short question answered by Gemini Nano itself, to prove the whole chain works on this computer.
 * Goes straight to Chrome (not through Firebase), so it can never fall back to the cloud and pass by mistake.
 */
export async function tryDeviceModel(question: string, signal?: AbortSignal): Promise<{ text: string; ms: number }> {
  const lm = languageModel();
  if (!lm) throw new Error("This browser doesn’t have built-in AI");
  const t0 = performance.now();
  const session = await lm.create({ ...DEVICE_IO, signal });
  try {
    if (!session.prompt) throw new Error("This Chrome can’t answer prompts yet");
    const text = (await session.prompt(question, { signal })).trim();
    return { text, ms: performance.now() - t0 };
  } finally {
    session.destroy?.();
  }
}
