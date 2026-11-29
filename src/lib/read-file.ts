import type { Where } from "@/types";
import { generate, hybridConfigured, type Preference } from "@/lib/ai/hybrid";

/**
 * Turns an attached file into text once, when it's attached, so every tool (and every Learn part written later)
 * reads the same words, and reloads and the library need nothing more than text.
 *  - TXT / Markdown: read as is.
 *  - Word (.docx): unzipped and read in the browser. Offline, nothing sent anywhere.
 *  - PDF: its text layer read in the browser with pdf.js. Offline. A scanned PDF (pictures of pages, no text)
 *    is read by Gemini in the cloud instead, because Gemini Nano doesn't take PDFs.
 *  - Images: read by the AI (hybrid: Gemini Nano on the device takes JPEG and PNG; the cloud otherwise).
 */

/** Most text kept from one file. The tools trim the material again for the model. */
export const MAX_FILE_TEXT = 30000;
const MAX_PDF_PAGES = 60;

export interface FileText {
  text: string;
  /** Where an AI read it; absent when the browser read it alone */
  where?: Where;
}

/** A friendly error: the composer shows the message as is */
export class FileReadError extends Error {}

const cap = (s: string) => s.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_FILE_TEXT);

export function fileKind(f: File): "text" | "docx" | "pdf" | "image" | null {
  const n = f.name.toLowerCase();
  if (f.type.startsWith("image/")) return "image";
  if (/\.(txt|md)$/.test(n)) return "text";
  if (n.endsWith(".docx")) return "docx";
  if (n.endsWith(".pdf") || f.type === "application/pdf") return "pdf";
  return null;
}

export async function readFileText(f: File, prefer: Preference): Promise<FileText> {
  switch (fileKind(f)) {
    case "text":
      return { text: cap(await f.text()) };
    case "docx":
      return { text: cap(await docxText(f)) };
    case "pdf": {
      const text = cap(await pdfText(f));
      // A real text layer: done, on this device
      if (text.replace(/\s/g, "").length >= 40) return { text };
      return readWithAi(f, "application/pdf", await base64(f), SCANNED_PDF, prefer, "This PDF is scanned (pictures of pages), and reading those needs Gemini in the cloud.");
    }
    case "image": {
      const img = await imageForModel(f);
      return readWithAi(f, img.mimeType, img.data, IMAGE, prefer);
    }
    default:
      throw new FileReadError("Use a PDF, Word (.docx), TXT or Markdown file, or an image.");
  }
}

// ---------- AI reading (images, scanned PDFs) ----------

const IMAGE =
  "This image is study material. Write out all the text in it, word for word, in reading order. Then describe every diagram, chart, table, graph or figure in enough detail to study from (what it shows, its labels and values). If it has no text, describe what it shows that a student would need. Plain text only, no preamble.";
const SCANNED_PDF =
  "This PDF is study material. Write out all its text, word for word, page by page, in reading order. Describe each diagram, chart or table in enough detail to study from. Plain text only, no preamble.";

async function readWithAi(f: File, mimeType: string, data: string, prompt: string, prefer: Preference, cloudOnly = ""): Promise<FileText> {
  if (!hybridConfigured) throw new FileReadError(`Scholia can't read ${f.name} because the AI isn't set up.`);
  // Gemini Nano takes JPEG and PNG only; anything else can only be read in the cloud
  const deviceCan = mimeType === "image/jpeg" || mimeType === "image/png";
  if (prefer === "device-only" && !deviceCan) throw new FileReadError(`${cloudOnly || `Reading ${f.name} needs Gemini in the cloud.`} Turn off On-device only, or pick Hybrid or Cloud, to use it.`);
  const files = [{ name: f.name, mimeType, data }];
  try {
    const res = await generate(prompt, { prefer, files });
    if (!res.text.trim()) throw new Error("empty");
    return { text: cap(res.text), where: res.where };
  } catch (e) {
    // The device started but couldn't read it: the cloud reads it, unless the user keeps it on the device
    if (prefer !== "device") throw new FileReadError(`Scholia couldn't read ${f.name}. ${prefer === "device-only" ? "Gemini Nano couldn't read it." : "Check your connection and try again."}`);
    console.warn("[Scholia] on-device read failed, reading in the cloud", e);
    try {
      const res = await generate(prompt, { prefer: "cloud", files });
      return { text: cap(res.text), where: res.where };
    } catch {
      throw new FileReadError(`Scholia couldn't read ${f.name}. Check your connection and try again.`);
    }
  }
}

async function base64(blob: Blob): Promise<string> {
  const url: string = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

/** JPEG or PNG at most 1600px across: Gemini Nano takes only those two, and a smaller image is read faster */
async function imageForModel(f: File): Promise<{ mimeType: string; data: string }> {
  const MAX = 1600;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(f);
  } catch {
    throw new FileReadError(`Scholia couldn't open ${f.name} as an image.`);
  }
  const keep = (f.type === "image/jpeg" || f.type === "image/png") && Math.max(bmp.width, bmp.height) <= MAX;
  if (keep) {
    bmp.close();
    return { mimeType: f.type, data: await base64(f) };
  }
  const s = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * s);
  canvas.height = Math.round(bmp.height * s);
  const g = canvas.getContext("2d");
  if (!g) throw new FileReadError(`Scholia couldn't open ${f.name} as an image.`);
  g.fillStyle = "#fff"; // transparent areas become white, not black
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new FileReadError(`Scholia couldn't open ${f.name} as an image.`);
  return { mimeType: "image/jpeg", data: await base64(blob) };
}

// ---------- PDF (pdf.js, in the browser) ----------

async function pdfText(f: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") throw new FileReadError(`${f.name} is password-protected. Remove the password and attach it again.`);
    throw new FileReadError(`Scholia couldn't open ${f.name} as a PDF.`);
  }
  const pages: string[] = [];
  let total = 0;
  for (let p = 1; p <= Math.min(doc.numPages, MAX_PDF_PAGES) && total < MAX_FILE_TEXT; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    let line = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str + (item.hasEOL ? "\n" : "");
    }
    pages.push(line.trim());
    total += line.length;
  }
  await doc.destroy();
  return pages.filter(Boolean).join("\n\n");
}

// ---------- Word (.docx, in the browser) ----------

/** A .docx is a zip; the text is in word/document.xml. Read just that entry, with the browser's own inflate. */
async function docxText(f: File): Promise<string> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const xml = await zipEntry(bytes, "word/document.xml");
  if (xml === null) throw new FileReadError(`Scholia couldn't read ${f.name}. Save it as .docx (Word 2007 or later) and attach it again.`);
  const paras = xml.split(/<\/w:p>/);
  const out: string[] = [];
  for (const p of paras) {
    let line = "";
    for (const m of p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)) line += m[1] !== undefined ? m[1] : m[0] === "<w:tab/>" ? "\t" : "\n";
    out.push(decodeXml(line));
  }
  return out.join("\n");
}

const decodeXml = (s: string) =>
  s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => {
    const named: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
    if (named[e.toLowerCase()]) return named[e.toLowerCase()];
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  });

async function zipEntry(b: Uint8Array, name: string): Promise<string | null> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // End of central directory record: the last 0x06054b50 within the final 64 KB
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= b.length; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) return null;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const entry = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (entry !== name) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = b.slice(start, start + size);
    if (method === 0) return dec.decode(raw);
    if (method !== 8) return null;
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return dec.decode(await new Response(stream).arrayBuffer());
  }
  return null;
}
