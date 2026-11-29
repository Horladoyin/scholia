import { getAI, getGenerativeModel, GoogleAIBackend, ResponseModality, type GenerativeModel } from "firebase/ai";
import { appCheckEnabled, firebaseApp, firebaseConfigured } from "@/lib/firebase";
import { rcString } from "@/lib/remote-config";

/**
 * Read aloud with a Gemini TTS model through Firebase AI Logic (cloud only: speech output isn't
 * available on-device). The answer streams back as 24 kHz 16-bit PCM, which is scheduled into an
 * AudioContext chunk by chunk so playback starts before the whole clip has arrived.
 * See .claude/skills/firebase-ai-logic-basics/references/tts_generation.md
 */

/** Prebuilt Gemini voices offered in Settings: [name, character] */
export const GEMINI_VOICES: [string, string][] = [
  ["Kore", "Firm"],
  ["Charon", "Informative"],
  ["Sulafat", "Warm"],
  ["Achird", "Friendly"],
  ["Aoede", "Breezy"],
  ["Puck", "Upbeat"],
  ["Zephyr", "Bright"],
  ["Leda", "Youthful"],
  ["Orus", "Firm"],
  ["Fenrir", "Excitable"],
];
export const DEFAULT_GEMINI_VOICE = "Kore";
export const isGeminiVoice = (v: string) => GEMINI_VOICES.some(([n]) => n === v);

/** Can the cloud voice run here? (Firebase configured, Web Audio present) */
export function cloudTtsAvailable(): boolean {
  return firebaseConfigured && typeof window !== "undefined" && typeof (window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext) === "function";
}

const models = new Map<string, GenerativeModel>();
function ttsModel(voice: string): GenerativeModel {
  const name = rcString("tts_model");
  const key = `${name}\n${voice}`;
  const hit = models.get(key);
  if (hit) return hit;
  const app = firebaseApp();
  if (!app) throw new Error("Firebase isn't configured");
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: appCheckEnabled });
  const m = getGenerativeModel(ai, {
    model: name,
    generationConfig: {
      responseModalities: [ResponseModality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });
  models.set(key, m);
  return m;
}

// The TTS model has no speed setting, so the pace goes in as a director's note
function prompt(text: string, rate: number): string {
  const pace = rate < 0.95 ? " Read slowly, with clear pauses." : rate > 1.1 ? " Read at a brisk pace." : "";
  return `[Director's Note: A clear, warm tutor reading study notes to a student.${pace} Read the transcript exactly as written.]\n\n${text}`;
}

// Long text goes in pieces so the first words play quickly; later pieces are requested while earlier ones play
function pieces(text: string, max = 700): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+["'”’)\]]*\s*|[^.!?]+$/g) || [text];
  const out: string[] = [];
  sentences.forEach((raw) => {
    const s = raw.trim();
    if (!s) return;
    const limit = out.length === 0 ? 240 : max; // a short first piece = a short wait
    if (out.length && out[out.length - 1].length + s.length < limit) out[out.length - 1] += " " + s;
    else out.push(s);
  });
  return out;
}

const rateOf = (mime: string) => Number(/rate=(\d+)/i.exec(mime)?.[1]) || 24000;

function decode(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Played clips are kept so pressing the same speaker again doesn't call the model again
interface Clip {
  rate: number;
  samples: Float32Array[];
}
const cache = new Map<string, Clip>();
const MAX_CACHED = 40;
function remember(key: string, clip: Clip) {
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
  cache.set(key, clip);
}

let ctx: AudioContext | null = null;
function audio(): AudioContext {
  if (!ctx || ctx.state === "closed") {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new C();
  }
  return ctx;
}

export interface CloudSpeech {
  /** Resolves when the last sample has played; rejects if the model fails before any audio plays */
  done: Promise<void>;
  stop: () => void;
}

/**
 * Speak `text` with a Gemini voice. Call from a click (or key press): the AudioContext is resumed
 * synchronously so the browser allows the sound.
 */
export function speakCloud(text: string, { voice, rate }: { voice: string; rate: number }): CloudSpeech {
  const ac = audio();
  void ac.resume();
  const sources = new Set<AudioBufferSourceNode>();
  let at = ac.currentTime + 0.05;
  let stopped = false;
  let started = false;
  let lastEnd: Promise<void> = Promise.resolve();

  const play = (samples: Float32Array, sampleRate: number) => {
    if (stopped || !samples.length) return;
    const buf = ac.createBuffer(1, samples.length, sampleRate);
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    at = Math.max(at, ac.currentTime + 0.02);
    src.start(at);
    at += buf.duration;
    sources.add(src);
    started = true;
    lastEnd = new Promise<void>((res) => {
      src.onended = () => {
        sources.delete(src);
        res();
      };
    });
  };

  const run = async () => {
    for (const piece of pieces(text)) {
      if (stopped) return;
      const key = `${rcString("tts_model")}\n${voice}\n${rate}\n${piece}`;
      const hit = cache.get(key);
      if (hit) {
        hit.samples.forEach((s) => play(s, hit.rate));
        continue;
      }
      const clip: Clip = { rate: 24000, samples: [] };
      // No AbortSignal: aborting leaves an unhandled AbortError inside the SDK. Stop ends the read loop
      // instead, which cancels the stream quietly.
      const res = await ttsModel(voice).generateContentStream(prompt(piece, rate));
      res.response.catch(() => {}); // only the stream is read
      if (stopped) return;
      let carry: number | null = null; // a byte left over when a chunk splits a 16-bit sample
      for await (const chunk of res.stream) {
        if (stopped) return;
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          const data = "inlineData" in part ? part.inlineData : undefined;
          if (!data?.data || !/^audio\//i.test(data.mimeType)) continue;
          clip.rate = rateOf(data.mimeType);
          let bytes = decode(data.data);
          if (carry !== null) {
            const joined = new Uint8Array(bytes.length + 1);
            joined[0] = carry;
            joined.set(bytes, 1);
            bytes = joined;
            carry = null;
          }
          if (bytes.length % 2) {
            carry = bytes[bytes.length - 1];
            bytes = bytes.subarray(0, bytes.length - 1);
          }
          const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          const samples = new Float32Array(bytes.length / 2);
          for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
          clip.samples.push(samples);
          play(samples, clip.rate);
        }
      }
      if (!clip.samples.length) throw new Error("The voice model returned no audio");
      remember(key, clip);
    }
  };

  const done = run().then(
    async () => {
      if (!stopped) await lastEnd;
    },
    (e) => {
      // Once some audio has played, a later failure just ends the reading early
      if (stopped || started) return;
      throw e;
    },
  );

  return {
    done,
    stop: () => {
      stopped = true;
      sources.forEach((s) => {
        try {
          s.stop();
        } catch {
          /* already ended */
        }
      });
      sources.clear();
    },
  };
}
