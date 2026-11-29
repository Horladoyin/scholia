"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ToolMode } from "@/types";
import { useAiStatus } from "@/hooks/use-ai-status";
import { useSettings } from "@/hooks/use-settings";
import { saveRequest } from "@/hooks/use-study-request";
import { fileKind, FileReadError, readFileText } from "@/lib/read-file";
import { deviceMaxChars } from "@/lib/ai/hybrid";
import { LEARN_PREFILL_KEY, PATHS, TOOL_PAGES } from "@/lib/routes";
import { readString, remove, writeString } from "@/lib/storage";
import { useShell, useShellHandlers } from "@/components/sites/scholia/shell/shell-context";
import { ArrowUpIcon, TOOL_ICONS } from "@/components/sites/scholia/icons";
import { ACCEPT, DEVICE_LANGS, EXAMPLE_ICONS, EXAMPLES, PLACEHOLDERS, TITLES, TOOLS } from "./home-data";
import { HeroIcons } from "./hero-icons";
import { OptionSelect } from "./option-select";
import { AI_PICK_KEY, AiPicker, type AiPick } from "./ai-pick";

const MAX_FILE = 10 * 1024 * 1024;
const MAX_FILES = 5;
const TOOL_LABEL: Record<ToolMode, string> = { learn: "Learn", summary: "Summary", quiz: "Quiz", flashcards: "Flashcards" };
const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

interface Attachment {
  id: string;
  file: File;
  kind: "document" | "image";
  /** What the file says, once read (see lib/read-file.ts) */
  text: string;
  url: string;
  reading: boolean;
  /** Where an AI read it (images, scanned PDFs) */
  where?: "device" | "cloud";
}

const initialOptions = () => Object.fromEntries(TOOL_PAGES.map((t) => [t, Object.fromEntries(TOOLS[t].options.map((o) => [o.key, o.value]))])) as Record<ToolMode, Record<string, string>>;

// Reports ?mode=… once the router knows it (after a client-side navigation, location.search can still be the old URL
// when the page mounts). Rendered in its own Suspense boundary so the rest of the page stays in the static HTML.
function ModeFromUrl({ onMode }: { onMode: (mode: string | null) => void }) {
  const mode = useSearchParams().get("mode");
  useEffect(() => onMode(mode), [mode, onMode]);
  return null;
}

export function HomeView() {
  const router = useRouter();
  const { mainRef } = useShell();
  const { settings, loaded } = useSettings();
  const status = useAiStatus();

  const [tool, setTool] = useState<ToolMode>("learn");
  const [title, setTitle] = useState(TITLES.learn);
  const [titleHidden, setTitleHidden] = useState(false);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [options, setOptions] = useState(initialOptions);
  const [openOpt, setOpenOpt] = useState<string | null>(null);
  const [optsOpen, setOptsOpen] = useState(false);
  const [error, setError] = useState("");
  const [aiPick, setAiPick] = useState<AiPick>("auto");
  /** Send was pressed while files were still being read */
  const [waiting, setWaiting] = useState(false);
  // The last choice in the AI pill's menu (localStorage is only read in the browser)
  useEffect(() => {
    const saved = readString(AI_PICK_KEY);
    if (saved === "device" || saved === "cloud") setAiPick(saved);
  }, []);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const attachRef = useRef<HTMLInputElement>(null);
  const attachRowRef = useRef<HTMLDivElement>(null);
  const optsRef = useRef<HTMLDivElement>(null);
  const optToggleRef = useRef<HTMLButtonElement>(null);
  const titleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Auto-grow the prompt box with its content (capped by max-h)
  function autoSize() {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 208) + "px";
  }
  useEffect(autoSize, [text]);

  function setMode(mode: ToolMode, focus = true) {
    setTool(mode);
    // Clear an untouched example from another tool so it doesn't carry over
    if (Object.values(EXAMPLES).flat().some((e) => e.text === (taRef.current?.value ?? text))) setText("");
    if (TITLES[mode] !== title) {
      setTitleHidden(true);
      clearTimeout(titleTimer.current);
      titleTimer.current = setTimeout(() => {
        setTitle(TITLES[mode]);
        setTitleHidden(false);
      }, 150);
    }
    setOpenOpt(null);
    setError("");
    if (focus) requestAnimationFrame(() => taRef.current?.focus());
  }

  // Start mode: ?mode=…, else the default tool from Settings. A lesson request handed over from another page fills the box.
  // undefined until ModeFromUrl has reported the URL
  const [urlMode, setUrlMode] = useState<string | null | undefined>(undefined);
  const started = useRef(false);
  useEffect(() => {
    if (!loaded || urlMode === undefined) return;
    const q = urlMode;
    if (started.current) {
      // Already on home and the link changed (e.g. /?mode=quiz from a page link): follow it
      if ((TOOL_PAGES as string[]).includes(q || "")) setMode(q as ToolMode, false);
      return;
    }
    started.current = true;
    const startMode = (TOOL_PAGES as string[]).includes(q || "") ? (q as ToolMode) : TOOL_PAGES.includes(settings.defaultTool) ? settings.defaultTool : "learn";
    setMode(startMode, false);
    const prefill = readString(LEARN_PREFILL_KEY, "session");
    if (prefill && q === "learn") {
      remove(LEARN_PREFILL_KEY, "session");
      setText(prefill);
      requestAnimationFrame(() => {
        const ta = taRef.current;
        if (!ta) return;
        ta.focus();
        ta.setSelectionRange(prefill.length, prefill.length);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, urlMode]);

  useEffect(() => () => clearTimeout(titleTimer.current), []);

  // Close option menus / the phone options panel on outside click
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!(t instanceof Element && t.closest(".tool-options .opt"))) setOpenOpt(null);
      if (optsRef.current && !optsRef.current.contains(t) && !optToggleRef.current?.contains(t)) setOptsOpen(false);
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);

  // Free image previews when leaving
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  });
  useEffect(() => () => filesRef.current.forEach((x) => x.url && URL.revokeObjectURL(x.url)), []);
  // Send was pressed while files were being read: go once the last one is done
  useEffect(() => {
    if (waiting && !files.some((x) => x.reading)) submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, files]);

  // New session / study tools from the sidebar act in place on this page
  useShellHandlers({
    onNewSession: () => {
      setText("");
      files.forEach((x) => x.url && URL.revokeObjectURL(x.url));
      setFiles([]);
      setError("");
      setWaiting(false);
      mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      setTimeout(() => taRef.current?.focus(), 250);
    },
    onStudyMode: (m) => setMode(m),
  });

  // Adds files to the row, above the text box, so you can still type instructions. Every tool takes documents and images.
  function acceptFiles(list: File[]) {
    setError("");
    const next = [...files];
    for (const f of list) {
      const isImage = f.type.startsWith("image/");
      const kind = isImage ? "image" : "document";
      if (!fileKind(f)) {
        setError(/\.doc$/i.test(f.name) ? `${f.name} is an old Word file. Save it as .docx and attach it again.` : "Use a PDF, Word (.docx), TXT or Markdown file, or an image.");
        continue;
      }
      if (f.size > MAX_FILE) {
        setError(`${f.name} is ${fmtSize(f.size)}. The limit is 10 MB.`);
        continue;
      }
      if (next.length >= MAX_FILES) {
        setError(`You can attach up to ${MAX_FILES} files.`);
        break;
      }
      if (next.some((x) => x.file.name === f.name && x.file.size === f.size)) continue;
      const x: Attachment = { id: Math.random().toString(36).slice(2), file: f, kind, text: "", url: isImage ? URL.createObjectURL(f) : "", reading: true };
      next.push(x);
      readAttachment(x);
    }
    setFiles(next);
    requestAnimationFrame(() => {
      if (attachRowRef.current) attachRowRef.current.scrollLeft = attachRowRef.current.scrollWidth;
    });
  }
  // Read each file into text as it's attached: TXT, Word and PDF in the browser; images (and scanned PDFs) by the AI,
  // on the device when it can, following the AI pick and On-device only
  function readAttachment(x: Attachment) {
    const prefer = status.deviceOnly || pick === "device" ? "device-only" : pick === "cloud" ? "cloud" : "device";
    readFileText(x.file, prefer)
      .then((r) => setFiles((fs) => fs.map((f) => (f.id === x.id ? { ...f, text: r.text, where: r.where, reading: false } : f))))
      .catch((e) => {
        console.warn("[Scholia] couldn't read", x.file.name, e);
        setFiles((fs) => fs.filter((f) => f.id !== x.id));
        if (x.url) URL.revokeObjectURL(x.url);
        setError(e instanceof FileReadError ? e.message : `Scholia couldn't read ${x.file.name}.`);
      });
  }
  function removeFile(id: string) {
    const x = files.find((f) => f.id === id);
    if (x?.url) URL.revokeObjectURL(x.url);
    setFiles(files.filter((f) => f.id !== id));
    taRef.current?.focus();
  }

  // Where the request will run: the live AI status, plus options that need the cloud (e.g. an output language)
  const language = options[tool].language;
  const cloudReason = language && !DEVICE_LANGS.includes(language) ? `The on-device model writes English, Spanish and Japanese. ${language} runs in the cloud.` : "";
  let where: "On-device" | "Cloud" | "Paused";
  let tip: string;
  if (status.using === "device" && cloudReason) {
    if (status.deviceOnly) {
      where = "Paused";
      tip = cloudReason.replace("runs in the cloud", "needs the cloud") + " Turn off On-device only in Settings, or pick another language.";
    } else {
      where = "Cloud";
      tip = cloudReason;
    }
  } else if (status.using === "device") {
    where = "On-device";
    tip = status.deviceOnly ? "On-device only is on. Everything runs on this device and nothing is sent to the cloud." : "Runs on your device, and switches to the cloud automatically if it needs to.";
  } else if (status.using === "cloud") {
    where = "Cloud";
    tip = "The AI built into your browser isn't available right now, so Scholia is using the cloud.";
  } else {
    where = "Paused";
    tip = status.deviceOnly ? "On-device only is on, and the built-in model isn't ready yet." : "You're offline and the built-in model isn't ready, so AI tools are paused.";
  }
  // Before the first status check, keep the page's original text
  if (status.device === "checking") {
    where = "On-device";
    tip = "Runs on your device when a local model is available, and switches to the cloud automatically when it isn't.";
  }
  // A choice made in the pill's menu, when it can run right now (otherwise Hybrid applies)
  // Learn writes whole courses, and only the cloud model does that well (Gemini Nano gets stuck on work this long)
  const learn = tool === "learn";
  const deviceBlock = learn
    ? "Learn writes whole courses in the cloud."
    : status.device === "checking" ? "Checking for the on-device model…" : status.device !== "available" ? "Gemini Nano isn’t ready in this browser." : cloudReason ? `${language} needs the cloud.` : "";
  const cloudBlock = status.deviceOnly ? "On-device only is on in Settings." : !status.online ? "You’re offline." : "";
  const pick: AiPick = (aiPick === "device" && deviceBlock) || (aiPick === "cloud" && cloudBlock) ? "auto" : aiPick;
  if (pick === "device") {
    where = "On-device";
    tip = "You picked On-device. Gemini Nano writes this in your browser, and nothing is sent to the cloud.";
  } else if (pick === "cloud") {
    where = "Cloud";
    tip = "You picked Cloud. Gemini in the cloud writes this one.";
  }
  // A long document: Gemini Nano can only take its start, so on Hybrid the cloud reads all of it
  const length = text.trim().length + files.reduce((n, x) => n + x.text.trim().length, 0);
  const budget = deviceMaxChars();
  if (length > budget && where === "On-device") {
    const k = (n: number) => `${Math.round(n / 1000)}k`;
    if (pick === "auto" && !status.deviceOnly && status.online && status.device !== "checking") {
      where = "Cloud";
      tip = `This is a long document (about ${k(length)} characters). Gemini Nano can read about ${k(budget)}, so Scholia reads all of it in the cloud.`;
    } else tip = `${tip} This is a long document (about ${k(length)} characters): Gemini Nano reads the first ${k(budget)}.`;
  }
  if (learn) {
    if (status.deviceOnly) {
      where = "Paused";
      tip = "Learn writes whole courses with Gemini in the cloud, so it’s off while On-device only is on. Summary, Quiz and Flashcards run on your device.";
    } else if (!status.online) {
      where = "Paused";
      tip = "Learn writes whole courses with Gemini in the cloud, so it needs a connection. Summary, Quiz and Flashcards work offline on your device.";
    } else {
      where = "Cloud";
      tip = "Learn writes whole courses with Gemini in the cloud. The chat beside each lesson runs on your device when it can.";
    }
  }
  function choosePick(p: AiPick) {
    setAiPick(p);
    if (p === "auto") remove(AI_PICK_KEY);
    else writeString(AI_PICK_KEY, p);
  }
  // Submit: open the chosen study tool
  function submit() {
    setError("");
    // Files still being read: start as soon as they're done (the effect below)
    if (files.some((x) => x.reading)) return setWaiting(true);
    setWaiting(false);
    // Typed text first (your instructions), then what the files say
    const fromFiles = files
      .filter((x) => x.text.trim())
      .map((x) => (files.length > 1 || text.trim() ? `--- ${x.file.name} ---\n${x.text.trim()}` : x.text.trim()))
      .join("\n\n");
    const prompt = [text.trim(), fromFiles].filter(Boolean).join("\n\n");
    if (!prompt) {
      taRef.current?.focus();
      return;
    }
    if (where === "Paused") return setError(tip);
    saveRequest(tool, {
      fresh: true,
      prompt,
      inputType: "text",
      fileName: files[0] ? files[0].file.name : "",
      fileNames: files.map((x) => x.file.name),
      options: options[tool],
      route: where === "Cloud" ? "cloud" : "device",
      ...(pick === "auto" || learn ? {} : { ai: pick }),
      reason: pick === "cloud" ? "You picked Cloud for this one." : where === "Cloud" ? tip : "",
    });
    router.push(PATHS[tool]);
  }

  return (
    <div className="bg-main-wrapper">
      <Suspense fallback={null}>
        <ModeFromUrl onMode={setUrlMode} />
      </Suspense>
      {/* Top Hero Section */}
      <div className="relative w-full overflow-hidden">
        {/* Background Floating Icons */}
        <HeroIcons />
        <div className="flex flex-col items-center justify-start relative z-10 min-h-screen max-md:min-h-[calc(100vh-57px)] pt-[14vh] max-md:pt-[7vh] pb-6">
          <div id="toolTabsWrap" className="w-full max-w-3xl px-4 md:px-8 mb-7 md:mb-[9vh]">
            {/* Tool tabs (above the headline) */}
            <div id="modePills" role="radiogroup" aria-label="Mode">
              {TOOL_PAGES.map((m) => {
                const Icon = TOOL_ICONS[m];
                return (
                  <button key={m} type="button" className={`mode-pill${tool === m ? " active" : ""}`} role="radio" aria-checked={tool === m} onClick={() => setMode(m)}>
                    <Icon aria-hidden={undefined} />
                    <span>{TOOL_LABEL[m]}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {/* Headline with logo in front */}
          <div id="heroHeadline" className="flex items-center justify-center gap-3 mb-6 px-4">
            <svg className="text-brand-primary shrink-0 w-9 h-9 md:w-11 md:h-11" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21.42 10.922a2 2 0 0 0-.019-3.838L12.83 4.34a2 2 0 0 0-1.66 0L2.6 7.08a2 2 0 0 0 0 3.832l8.57 2.744a2 2 0 0 0 1.66 0z" />
              <path d="M22 10v6" />
              <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
            </svg>
            <h1 className="text-[1.75rem] md:text-[2.15rem] font-serif font-medium transition-opacity duration-150 text-brand-dark dark:text-white tracking-tight" style={titleHidden ? { opacity: 0 } : undefined}>
              {title}
            </h1>
          </div>
          <div className="w-full max-w-3xl relative z-20 mb-8 px-4 md:px-8">
            <div
              id="promptCard"
              className={`border-2 border-brand-primary rounded-2xl px-3 pt-2 pb-2.5 bg-white/90 dark:bg-surface-container/90 backdrop-blur-sm shadow-glow-primary${dragging ? " dragging" : ""}`}
              onDragEnter={(e) => {
                if (e.dataTransfer.types.includes("Files")) {
                  e.preventDefault();
                  dragDepth.current++;
                  setDragging(true);
                }
              }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes("Files")) e.preventDefault();
              }}
              onDragLeave={() => {
                if (--dragDepth.current <= 0) {
                  dragDepth.current = 0;
                  setDragging(false);
                }
              }}
              onDrop={(e) => {
                dragDepth.current = 0;
                setDragging(false);
                const list = e.dataTransfer.files ? [...e.dataTransfer.files] : [];
                if (list.length) {
                  e.preventDefault();
                  acceptFiles(list);
                }
              }}
            >
              {/* Attached files: a row at the top of the box, in every input type */}
              <div ref={attachRowRef} className={`attach-row${files.length ? "" : " hidden"}`} aria-label="Attached files">
                {files.map((x) => {
                  const del = (
                    <button type="button" className="att-x" aria-label={`Remove ${x.file.name}`} onClick={() => removeFile(x.id)}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M18 6 6 18" />
                        <path d="m6 6 12 12" />
                      </svg>
                    </button>
                  );
                  if (x.kind === "image")
                    return (
                      <div key={x.id} className={`att img${x.reading ? " reading" : ""}`} style={{ backgroundImage: `url('${x.url}')` }} title={x.reading ? `Reading ${x.file.name}…` : x.where ? `${x.file.name}, read ${x.where === "device" ? "on this device" : "in the cloud"}` : x.file.name} role="img" aria-label={x.file.name} aria-busy={x.reading}>
                        {del}
                      </div>
                    );
                  return (
                    <div key={x.id} className={`att doc${x.reading ? " reading" : ""}`} title={x.file.name} aria-busy={x.reading}>
                      <span className="att-ic">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                          <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                        </svg>
                      </span>
                      <span className="min-w-0">
                        <span className="att-name">{x.file.name}</span>
                        <span className="att-meta">
                          {x.reading ? "Reading…" : `${(x.file.name.split(".").pop() || "File").toUpperCase()}, ${fmtSize(x.file.size)}${x.where === "cloud" ? ", read in the cloud" : ""}`}
                        </span>
                      </span>
                      {del}
                    </div>
                  );
                })}
              </div>
              <textarea
                ref={taRef}
                className="w-full bg-transparent border-none resize-none focus:ring-0 text-brand-dark dark:text-white placeholder-gray-800 dark:placeholder-gray-500 text-sm max-h-52 px-2 py-3 overflow-y-auto"
                rows={2}
                placeholder={PLACEHOLDERS[tool]}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError("");
                }}
                onKeyDown={(e) => {
                  // Ctrl+Enter / Cmd+Enter submits
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    submit();
                  }
                }}
                onPaste={(e) => {
                  // Pasting a file or screenshot attaches it (text mode stays on)
                  const list = [...e.clipboardData.items]
                    .filter((i) => i.kind === "file")
                    .map((i) => i.getAsFile())
                    .filter((f): f is File => !!f);
                  if (list.length) {
                    e.preventDefault();
                    acceptFiles(list);
                  }
                }}
              />
              <div id="promptFoot" className="flex items-center justify-between gap-2 mt-1 text-sm text-gray-500 dark:text-gray-400 px-1">
                <div className="flex items-center gap-2 min-w-0 flex-1 font-sans">
                  {/* Phones: options collapse behind this button */}
                  <button
                    ref={optToggleRef}
                    type="button"
                    className="opt-toggle"
                    aria-expanded={optsOpen}
                    aria-controls="toolOptions"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOptsOpen((o) => !o);
                    }}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="21" x2="14" y1="4" y2="4" />
                      <line x1="10" x2="3" y1="4" y2="4" />
                      <line x1="21" x2="12" y1="12" y2="12" />
                      <line x1="8" x2="3" y1="12" y2="12" />
                      <line x1="21" x2="16" y1="20" y2="20" />
                      <line x1="12" x2="3" y1="20" y2="20" />
                      <line x1="14" x2="14" y1="2" y2="6" />
                      <line x1="8" x2="8" y1="10" y2="14" />
                      <line x1="16" x2="16" y1="18" y2="22" />
                    </svg>
                    <span>Options</span>
                  </button>
                  {/* Per-tool options */}
                  <div ref={optsRef} id="toolOptions" className={`tool-options${optsOpen ? " open" : ""}`}>
                    {TOOLS[tool].options.map((o) => (
                      <OptionSelect
                        key={`${tool}:${o.key}`}
                        option={o}
                        value={options[tool][o.key]}
                        open={openOpt === o.key}
                        onOpen={() => setOpenOpt(o.key)}
                        onClose={() => setOpenOpt(null)}
                        onChoose={(v) => setOptions((all) => ({ ...all, [tool]: { ...all[tool], [o.key]: v } }))}
                      />
                    ))}
                  </div>
                  {/* Attach: a document or an image, in every tool */}
                  <button
                    type="button"
                    title="Attach a file"
                    aria-label="Attach a file"
                    className="flex items-center p-1.5 rounded-md hover:text-brand-dark dark:hover:text-white transition-colors"
                    onClick={() => {
                      const input = attachRef.current;
                      if (!input) return;
                      input.value = "";
                      input.click();
                    }}
                  >
                    <svg fill="none" height="16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" width="16" aria-hidden="true">
                      <path d="M12 5v14" />
                      <path d="M5 12h14" />
                    </svg>
                  </button>
                  <input
                    ref={attachRef}
                    type="file"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    multiple
                    accept={ACCEPT}
                    onChange={(e) => {
                      acceptFiles([...(e.target.files || [])]);
                      e.target.value = "";
                    }}
                  />
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {/* Where the AI runs: Hybrid (on-device first, cloud fallback), On-device or Cloud */}
                  <AiPicker pick={pick} where={where} tip={tip} deviceBlock={deviceBlock} cloudBlock={cloudBlock} onPick={choosePick} />
                  <button
                    type="button"
                    aria-label="Start"
                    className="bg-brand-primary text-white p-2 rounded-md hover:bg-indigo-700 transition-colors focus:outline-hidden focus:ring-2 focus:ring-brand-primary focus:ring-offset-2 dark:focus:ring-offset-surface-container"
                    onClick={submit}
                  >
                    <ArrowUpIcon width={16} height={16} strokeWidth={2} />
                  </button>
                </div>
              </div>
            </div>
            {/* Inline error / status */}
            <div className={`mt-3 text-sm text-center text-red-600 dark:text-red-400${error ? "" : " hidden"}`}>{error}</div>
            <div className={`mt-3 text-sm text-center text-gray-500 dark:text-gray-400${waiting && !error ? "" : " hidden"}`} role="status">
              Reading your files. This starts as soon as they’re ready.
            </div>
          </div>
          {/* Example cards (can be turned off in Settings) */}
          {settings.showExamples !== false && (
            <div className="mx-auto w-full max-w-3xl px-4 md:px-8">
              <h2 className="ex-heading">Try an example</h2>
              {/* Index cards: a ruled title line, then the prompt on lined paper */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {EXAMPLES[tool].map((ex) => {
                  const pick = () => {
                    setText(ex.text);
                    requestAnimationFrame(() => {
                      taRef.current?.focus();
                      taRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                    });
                  };
                  return (
                    <button key={ex.title} type="button" className="ex-card" onClick={pick} title={`Use this example: ${ex.title}`}>
                      <span className="ex-head">
                        <svg className="ex-icon" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                          {EXAMPLE_ICONS[ex.icon]}
                        </svg>
                        <span className="ex-title">{ex.title}</span>
                      </span>
                      <span className="ex-lines">{ex.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
