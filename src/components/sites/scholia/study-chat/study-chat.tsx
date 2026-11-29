"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ChatContext } from "@/types";
import { useAiStatus } from "@/hooks/use-ai-status";
import { useSettings } from "@/hooks/use-settings";
import { readJson, readString, writeJson, writeString } from "@/lib/storage";
import { generate, hybridConfigured, type Preference } from "@/lib/ai/hybrid";
import { fileKind, FileReadError, readFileText } from "@/lib/read-file";
import { useShell } from "@/components/sites/scholia/shell/shell-context";
import { ArrowUpIcon, ChatIcon, ChipIcon, CloudIcon, DockIcon, FileIcon, ImageIcon, PauseCircleIcon, PlusSmallIcon, SparkIcon, TrashIcon, XIcon } from "@/components/sites/scholia/icons";
import { contextText } from "./chat-context";

/**
 * "Ask" chat for follow-up questions about the page you're on (a study guide, quiz results, a deck).
 * Answers come from Firebase AI Logic hybrid inference (src/lib/ai/hybrid.ts):
 *  - on-device first (Gemini Nano in Chrome), the cloud when the device can't;
 *  - very long questions prefer the cloud; "On-device only" never leaves the device;
 *  - no model and no cloud (offline, or "On-device only" without a model): the chat is paused;
 *  - before the Firebase project is configured, the chat says so.
 * The badge on each answer shows where the SDK actually ran it.
 * The "Ask" button renders where you place this component; the panel and rail go into the shell's chat slot.
 */

type Where = "device" | "cloud" | "none";
interface Msg {
  role: "me" | "ai";
  text: string;
  files?: { name: string; kind: "image" | "document" }[];
  where?: Where;
  why?: string;
  nano?: boolean;
  secs?: string;
}
interface Pending {
  id: string;
  file: File;
  kind: "image" | "document";
  /** What the file says, once read (lib/read-file.ts) */
  text: string;
  url: string;
  reading: boolean;
}

export interface StudyChatProps {
  /** Chat history is kept per key for this tab */
  chatKey: string;
  /** What the chat is about, for its labels ("Ask about this guide") */
  kind: string;
  context: () => ChatContext;
  suggestions?: () => string[];
  /** Hide the button and rail (and close the panel), e.g. while a quiz is still running */
  visible?: boolean;
  /** Change this number to clear the chat (e.g. a new quiz round) */
  resetSignal?: number;
}

const DOCK_KEY = "scholia.chat.docked";
const MAX_FILES = 5;
const MAX_SIZE = 10 * 1024 * 1024;
const newId = () => Math.random().toString(36).slice(2);
const now = () => performance.now();
const wide = () =>window.matchMedia("(min-width: 1024px)").matches;
const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

// Small markdown: paragraphs, "- " lists, **bold**, `code`, _From …_ source lines
function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|_(From [^_]+)_/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1] !== undefined) out.push(<b key={m.index}>{m[1]}</b>);
    else if (m[2] !== undefined) out.push(<code key={m.index}>{m[2]}</code>);
    else out.push(<span key={m.index} className="sc-src">{m[3]}</span>);
    last = re.lastIndex;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
function Markdown({ text }: { text: string }) {
  return (
    <>
      {text
        .trim()
        .split(/\n{2,}/)
        .map((block, i) => {
          const lines = block.split("\n");
          if (lines.every((l) => /^\s*[-•*] /.test(l)))
            return (
              <ul key={i}>
                {lines.map((l, j) => (
                  <li key={j}>{inline(l.replace(/^\s*[-•*] /, ""))}</li>
                ))}
              </ul>
            );
          return (
            <p key={i}>
              {lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(l)}
                </Fragment>
              ))}
            </p>
          );
        })}
    </>
  );
}

export function StudyChat({ chatKey, kind, context, suggestions, visible = true, resetSignal = 0 }: StudyChatProps) {
  const { chatSlot } = useShell();
  const status = useAiStatus();
  const { settings } = useSettings();
  const storeKey = `scholia.chat.${chatKey}`;

  const [log, setLog] = useState<Msg[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [err, setErr] = useState("");
  const [mounted, setMounted] = useState(false);
  // The portal target only exists in the browser
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const attsRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  });

  // History for this tab
  useEffect(() => {
    // sessionStorage is only readable in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLog(readJson<Msg[]>(storeKey, [], "session"));
  }, [storeKey]);
  const save = useCallback((next: Msg[]) => writeJson(storeKey, next.slice(-40), "session"), [storeKey]);

  // A new round clears the chat
  const firstReset = useRef(true);
  useEffect(() => {
    if (firstReset.current) {
      firstReset.current = false;
      return;
    }
    // A parent-driven reset: clear the chat when resetSignal changes
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLog([]);
    save([]);
  }, [resetSignal, save]);

  // Desktop: if you left the chat docked, it stays docked on the next page
  const remember = (v: boolean) => {
    if (wide()) writeString(DOCK_KEY, v ? "1" : "0");
  };
  useEffect(() => {
    // Screen width and the saved dock state are only known in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!visible) setOpen(false);
    else if (wide() && readString(DOCK_KEY) === "1") setOpen(true);
  }, [visible]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log, open]);

  // Free image previews when the page goes away
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  });
  useEffect(() => () => pendingRef.current.forEach((x) => x.url && URL.revokeObjectURL(x.url)), []);

  function openPanel(focus = true) {
    setOpen(true);
    if (focus) setTimeout(() => taRef.current?.focus(), 60);
  }

  function addFiles(list: File[]) {
    setErr("");
    const next = [...pending];
    for (const f of list) {
      const k = f.type.startsWith("image/") ? "image" : "document";
      if (!fileKind(f)) {
        setErr(/\.doc$/i.test(f.name) ? `${f.name} is an old Word file. Save it as .docx and attach it again.` : "Use a PDF, Word (.docx), TXT or Markdown file, or an image.");
        continue;
      }
      if (f.size > MAX_SIZE) {
        setErr(`${f.name} is ${fmtSize(f.size)}. The limit is 10 MB.`);
        continue;
      }
      if (next.length >= MAX_FILES) {
        setErr(`You can attach up to ${MAX_FILES} files.`);
        break;
      }
      if (next.some((x) => x.file.name === f.name && x.file.size === f.size)) continue;
      const x: Pending = { id: newId(), file: f, kind: k, text: "", url: k === "image" ? URL.createObjectURL(f) : "", reading: true };
      next.push(x);
      // Read it into text now: TXT, Word and PDF in the browser; images (and scanned PDFs) by the AI, on the device when it can
      readFileText(f, route("").prefer)
        .then((r) => setPending((ps) => ps.map((p) => (p.id === x.id ? { ...p, text: r.text.slice(0, 8000), reading: false } : p))))
        .catch((e) => {
          console.warn("[Scholia] couldn't read", f.name, e);
          setPending((ps) => ps.filter((p) => p.id !== x.id));
          if (x.url) URL.revokeObjectURL(x.url);
          setErr(e instanceof FileReadError ? e.message : `Scholia couldn't read ${f.name}.`);
        });
    }
    setPending(next);
    requestAnimationFrame(() => {
      if (attsRef.current) attsRef.current.scrollLeft = attsRef.current.scrollWidth;
    });
  }
  function removeFile(id: string) {
    const x = pending.find((p) => p.id === id);
    if (x?.url) URL.revokeObjectURL(x.url);
    setPending(pending.filter((p) => p !== x));
    taRef.current?.focus();
  }

  // How to ask for this question, from the live AI status. The SDK makes the final call.
  function route(q: string): { where: Where; why: string; prefer: Preference } {
    const s = statusRef.current;
    if (s.using === "none") return { where: "none", prefer: "device-only", why: s.deviceOnly ? "On-device only is on, and there’s no on-device model here." : "You’re offline and there’s no on-device model here." };
    if (s.deviceOnly) return { where: "device", prefer: "device-only", why: "On-device only is on, so this stayed on your device." };
    if (q.length > 400 && s.online) return { where: "cloud", prefer: "cloud", why: "Long question, so it went to the cloud." };
    if (s.using === "device") return { where: "device", prefer: "device", why: "Quick question, answered on your device." };
    return { where: "cloud", prefer: "device", why: "The AI built into your browser isn’t available, so Scholia used the cloud." };
  }

  // Why it ran where it did, once the SDK has said
  function whyRan(r: ReturnType<typeof route>, ran: "device" | "cloud"): string {
    if (ran === r.where) return r.why;
    return ran === "device" ? "The cloud couldn’t be reached, so your device answered." : "The on-device model couldn’t take this one, so Scholia used the cloud.";
  }

  const systemPrompt = (ctx: ChatContext) =>
    `You are Scholia's study helper. Answer the student's questions using the study material below. Be clear and friendly, under 150 words. Use short paragraphs or "- " bullets. If the material doesn't cover the question, say so in one line, then give a brief general answer.\n\n${contextText(ctx)}`;

  // On-device inference is single-turn, so the last few messages ride along in the prompt
  function withHistory(q: string): string {
    const recent = log.filter((m) => m.text).slice(-6);
    if (!recent.length) return q;
    return `Conversation so far:\n${recent.map((m) => `${m.role === "me" ? "Student" : "Scholia"}: ${m.text}`).join("\n")}\n\nStudent: ${q}`;
  }

  async function ask(raw: string) {
    let q = raw.trim();
    if ((!q && !pending.length) || busy) return;
    if (pending.some((x) => x.reading)) return setErr("Still reading your files. Send again in a moment.");
    const atts = pending;
    setPending([]);
    setErr("");
    if (!q) q = atts.length > 1 ? "Explain these files." : "Explain this file.";
    setBusy(true);
    const ctx = context();
    // What the model reads: the question, then what the files say
    const full = atts.length
      ? `${q}\n\nAttached files:\n${atts.map((x) => (x.text.trim() ? `--- ${x.file.name} ---\n${x.text.trim()}` : `[${x.kind === "image" ? "Image" : "Document"}] ${x.file.name}`)).join("\n\n")}`
      : q;
    atts.forEach((x) => x.url && URL.revokeObjectURL(x.url));
    const r = route(full);
    const me: Msg = { role: "me", text: q, files: atts.map((x) => ({ name: x.file.name, kind: x.kind })) };
    let msg: Msg = { role: "ai", text: "", where: r.where, why: r.why };
    const base = [...log, me];
    const put = (m: Msg) => {
      msg = m;
      setLog([...base, m]);
    };
    put(msg);
    const t0 = now();
    const done = (m: Msg) => {
      const final = { ...m, secs: ((now() - t0) / 1000).toFixed(1) };
      put(final);
      save([...base, final]);
      setBusy(false);
    };
    if (r.where === "none") {
      setTimeout(() => done({ ...msg, text: `AI is paused. ${r.why} Go online, or turn off “On-device only” in Settings, and ask again.` }), 300);
      return;
    }
    if (hybridConfigured) {
      try {
        const res = await generate(withHistory(full), { system: systemPrompt(ctx), prefer: r.prefer, onText: (t) => put({ ...msg, text: t }) });
        done({ ...msg, text: res.text, where: res.where, why: whyRan(r, res.where), nano: res.where === "device" });
      } catch (e) {
        console.error("[Scholia] hybrid inference failed", e);
        const why = r.prefer === "device-only" ? "On-device only is on, and the on-device model couldn’t answer." : "Neither the on-device model nor the cloud could answer.";
        done({ ...msg, text: `Sorry, I couldn’t get an answer. ${why} Try again in a moment.`, why });
      }
      return;
    }
    done({ ...msg, text: "The AI isn’t set up yet, so I can’t answer. Add the Firebase config (see .env.example) and reload.", why: "Firebase config is missing." });
  }

  function grow() {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`;
  }
  function submit() {
    const q = draft;
    setDraft("");
    requestAnimationFrame(grow);
    void ask(q);
  }

  const canSend = !busy && (!!draft.trim() || pending.length > 0);

  // Status pill
  let label: string;
  let tip: string;
  let StatusIcon = ChipIcon;
  if (status.using === "device") {
    label = "On-device";
    tip = status.deviceOnly ? "On-device only is on. Everything runs on this device and nothing is sent to the cloud." : "Quick questions run on your device. Very long ones switch to the cloud automatically.";
  } else if (status.using === "cloud") {
    label = "Cloud";
    StatusIcon = CloudIcon;
    tip = "The AI built into your browser isn’t available right now, so Scholia is using the cloud.";
  } else {
    label = "Paused";
    tip = status.deviceOnly ? "On-device only is on, and the built-in model isn’t ready yet." : "You’re offline and the built-in model isn’t ready, so the chat is paused.";
  }

  function meta(m: Msg) {
    if (m.where === "none")
      return (
        <span className="sc-meta err">
          <PauseCircleIcon />
          Paused
        </span>
      );
    if (settings.showRunBadge === false) return null;
    const Icon = m.where === "cloud" ? CloudIcon : ChipIcon;
    return (
      <span className="sc-meta" title={m.why || ""}>
        <Icon />
        {m.where === "cloud" ? "Cloud" : m.nano ? "Gemini Nano, on-device" : "On-device"}
        {m.secs ? ` in ${m.secs}s` : ""}
      </span>
    );
  }

  const ctx = open ? context() : null;

  const panel = (
    <aside
      className={`sc-panel${open ? " open" : ""}`}
      role="dialog"
      aria-label={`Ask about this ${kind}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const l = e.dataTransfer.files ? [...e.dataTransfer.files] : [];
        if (l.length) {
          e.preventDefault();
          addFiles(l);
        }
      }}
    >
      <div className="sc-inner">
        <div className="sc-head">
          <div className="sc-head-t">
            <b>Ask about this {kind}</b>
            <span className="sc-sub">{ctx?.title}</span>
          </div>
          <button
            type="button"
            className="sc-icon-btn sc-clear"
            title="Clear chat"
            aria-label="Clear chat"
            onClick={() => {
              setLog([]);
              save([]);
              taRef.current?.focus();
            }}
          >
            <TrashIcon />
          </button>
          <button
            type="button"
            className="sc-icon-btn sc-close"
            title="Close chat"
            aria-label="Close chat"
            onClick={() => {
              setOpen(false);
              remember(false);
            }}
          >
            <DockIcon />
          </button>
        </div>
        <div className="sc-log" aria-live="polite" ref={logRef}>
          {!log.length ? (
            <div className="sc-empty">
              <h3>Stuck on something?</h3>
              <p>Ask anything about {ctx?.title}. Quick questions run on your device when it can.</p>
              <div className="sc-sugg">
                {(suggestions ? suggestions() : []).slice(0, 3).map((s) => (
                  <button key={s} type="button" onClick={() => void ask(s)}>
                    <SparkIcon />
                    <span>{s}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            log.map((m, i) =>
              m.role === "me" ? (
                <Fragment key={i}>
                  {m.files && m.files.length > 0 && (
                    <div className="sc-me-files">
                      {m.files.map((f) => (
                        <span key={f.name} className="sc-me-file" title={f.name}>
                          {f.kind === "image" ? <ImageIcon /> : <FileIcon />}
                          <span>{f.name}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="sc-me">{m.text}</div>
                </Fragment>
              ) : (
                <div key={i} className="sc-ai">
                  {m.text ? (
                    <>
                      <Markdown text={m.text} />
                      {meta(m)}
                    </>
                  ) : (
                    <span className="sc-dots">
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                </div>
              ),
            )
          )}
        </div>
        <form
          className="sc-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="sc-box">
            <div className="sc-atts" aria-label="Attached files" ref={attsRef}>
              {pending.map((x) => {
                const del = (
                  <button type="button" className="sc-att-x" aria-label={`Remove ${x.file.name}`} onClick={() => removeFile(x.id)}>
                    <XIcon />
                  </button>
                );
                if (x.kind === "image")
                  return (
                    <div key={x.id} className="sc-att img" style={{ backgroundImage: `url('${x.url}')`, opacity: x.reading ? 0.6 : 1 }} title={x.reading ? `Reading ${x.file.name}…` : x.file.name} role="img" aria-label={x.file.name} aria-busy={x.reading}>
                      {del}
                    </div>
                  );
                return (
                  <div key={x.id} className="sc-att doc" title={x.file.name} style={{ opacity: x.reading ? 0.6 : 1 }} aria-busy={x.reading}>
                    <span className="sc-att-ic">
                      <FileIcon />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="sc-att-name">{x.file.name}</span>
                      <span className="sc-att-meta">
                        {x.reading ? "Reading…" : `${(x.file.name.split(".").pop() || "File").toUpperCase()}, ${fmtSize(x.file.size)}`}
                      </span>
                    </span>
                    {del}
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="sc-plus"
              title="Attach a file"
              aria-label="Attach a file"
              onClick={() => {
                if (fileRef.current) {
                  fileRef.current.value = "";
                  fileRef.current.click();
                }
              }}
            >
              <PlusSmallIcon />
            </button>
            <input
              ref={fileRef}
              type="file"
              className="sc-file"
              multiple
              hidden
              accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,text/markdown,image/png,image/jpeg,image/webp"
              onChange={(e) => {
                addFiles([...(e.target.files || [])]);
                e.target.value = "";
                taRef.current?.focus();
              }}
            />
            <textarea
              ref={taRef}
              rows={1}
              placeholder="Ask a follow-up question…"
              aria-label="Your question"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                grow();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              onPaste={(e) => {
                const list = [...e.clipboardData.items]
                  .filter((i) => i.kind === "file")
                  .map((i) => i.getAsFile())
                  .filter((f): f is File => !!f);
                if (list.length) {
                  e.preventDefault();
                  addFiles(list);
                }
              }}
            />
            <div className={`sc-ai-status${status.using === "none" ? " paused" : ""}`} tabIndex={0} aria-label={`AI: ${label}. ${tip}`}>
              <span className="sc-ai-pill">
                <span className="sc-ai-ic">
                  <StatusIcon />
                </span>
                <span className="sc-ai-text">{label}</span>
              </span>
              <span role="tooltip" className="sc-ai-tip">
                <b>Hybrid AI</b>
                <span className="sc-ai-tip-text">{tip}</span>
              </span>
            </div>
            <button type="submit" className="sc-send" aria-label="Send" disabled={!canSend}>
              <ArrowUpIcon />
            </button>
          </div>
          <p className="sc-err" hidden={!err}>
            {err}
          </p>
          <p className="sc-note">Answers are based on this {kind}.</p>
        </form>
      </div>
    </aside>
  );

  const rail = (
    <div className={`sc-rail${open ? " docked" : ""}${visible ? "" : " off"}`}>
      <button
        type="button"
        className="sc-rail-btn"
        title={`Ask about this ${kind}`}
        onClick={() => {
          openPanel();
          remember(true);
        }}
      >
        <span className="sc-rail-ic">
          <ChatIcon />
        </span>
        Ask
      </button>
    </div>
  );

  return (
    <>
      <button
        type="button"
        className={`fc-btn sc-btn${visible ? "" : " hidden"}`}
        title={`Ask about this ${kind}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            setOpen(false);
            remember(false);
          } else {
            openPanel();
            remember(true);
          }
        }}
      >
        <ChatIcon />
        <span>Ask</span>
      </button>
      {chatSlot &&
        createPortal(
          <>
            {panel}
            {rail}
          </>,
          chatSlot,
        )}
      {mounted && createPortal(<div className={`sc-backdrop${open ? " open" : ""}`} onClick={() => setOpen(false)} />, document.body)}
    </>
  );
}
