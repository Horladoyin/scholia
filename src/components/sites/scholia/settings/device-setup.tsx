"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAiStatus } from "@/hooks/use-ai-status";
import { browserInfo, computerInfo, MIN_CHROME, tryDeviceModel, type BrowserInfo, type CheckResult, type ComputerInfo } from "@/lib/on-device-ai";
import { OUTLINE_BTN } from "./controls";

/**
 * "Get it running on this computer": the four things Gemini Nano needs, checked live, in order.
 * Each step is read from the browser itself (Client Hints, the Prompt API, Chrome's availability()),
 * never asked of the learner, and the whole list checks again when they come back to the tab
 * (after updating Chrome, say). The last step asks the model a real question, so "ready" means it answered.
 */

type StepState = "done" | "todo" | "busy" | "blocked" | "waiting";

interface Step {
  title: string;
  state: StepState;
  /** One line under the title */
  note?: ReactNode;
  /** What to do, shown on the step that needs the learner */
  body?: ReactNode;
}

const TEST_QUESTION = "In one sentence, why does testing yourself help you remember?";
const PRIMARY_BTN = "h-9 px-4 rounded-lg bg-brand-primary text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary";

/** A chrome:// address: pages can't open these, so it's copied for the learner to paste into a new tab */
function ChromeAddress({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = () => {
    navigator.clipboard?.writeText(url).then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1600);
      },
      () => {},
    );
  };
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-gray-200 bg-gray-50 py-0.5 pl-2 pr-0.5 align-middle dark:border-surface-container-high dark:bg-surface-container-high">
      <code className="truncate text-[12.5px] text-brand-dark dark:text-white">{url}</code>
      <button
        type="button"
        onClick={copy}
        className="rounded px-1.5 py-0.5 text-xs font-medium text-brand-primary hover:bg-white focus-visible:outline-2 focus-visible:outline-brand-primary dark:text-indigo-300 dark:hover:bg-surface-container"
        aria-label={`Copy ${url}`}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}

function Marker({ n, state }: { n: number; state: StepState }) {
  const base = "relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold";
  if (state === "done")
    return (
      <span className={`${base} bg-brand-primary text-white`} aria-hidden>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    );
  if (state === "blocked")
    return (
      <span className={`${base} border-2 border-red-500 bg-white text-red-600 dark:bg-surface-container dark:text-red-400`} aria-hidden>
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </span>
    );
  if (state === "waiting")
    return (
      <span className={`${base} border-2 border-gray-200 bg-white text-gray-400 dark:border-surface-container-high dark:bg-surface-container dark:text-gray-500`} aria-hidden>
        {n}
      </span>
    );
  return (
    <span className={`${base} border-2 border-brand-primary bg-white text-brand-primary dark:bg-surface-container dark:text-indigo-300`} aria-hidden>
      {state === "busy" ? <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" /> : n}
    </span>
  );
}

const CHECK_WORD: Record<CheckResult, string> = { pass: "Meets it", fail: "Doesn’t meet it", unknown: "Only Chrome can check" };

/** One of the model's needs, ticked when the page could check it */
function Need({ ok, children, detail }: { ok: CheckResult; children: ReactNode; detail?: ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="mt-0.5 shrink-0" aria-hidden>
        {ok === "pass" ? (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-brand-primary dark:text-indigo-300">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        ) : ok === "fail" ? (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-red-600 dark:text-red-400">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="text-gray-400 dark:text-gray-500">
            <circle cx="12" cy="12" r="8" strokeDasharray="3 3.3" />
          </svg>
        )}
      </span>
      <span className="min-w-0">
        <span className="sr-only">{CHECK_WORD[ok]}: </span>
        <span className="text-brand-dark dark:text-white">{children}</span>
        {detail && <span className="block text-gray-500 dark:text-gray-400">{detail}</span>}
      </span>
    </li>
  );
}

/** Graphics built into the processor (shared memory, no card of its own): Intel HD/UHD/Iris, AMD's unnamed "Radeon Graphics" */
const BUILT_IN_GPU = /intel.*\b(hd|uhd|iris)\b|^amd radeon\(tm\) graphics$|radeon.*vega \d+ graphics/i;

/** The model's needs, line by line: ticked where a web page can read it, "only Chrome can check" where it can't */
function ComputerNeeds({ pc }: { pc: ComputerInfo | null }) {
  if (!pc) return null;
  const ramKnown = pc.ramGb !== null;
  const lowRam = ramKnown && pc.ramGb! < 8; // deviceMemory tops out at 8, so only "under 8" is a sure no for 16 GB
  const fewCores = pc.cores > 0 && pc.cores < 4;
  const cpuRoute: CheckResult = lowRam || fewCores ? "fail" : "unknown";
  const cpuDetail = [
    pc.cores ? `${pc.cores} CPU cores${fewCores ? "" : " is enough"}` : "",
    !ramKnown ? "" : lowRam ? `about ${pc.ramGb} GB of RAM` : "RAM shows as 8 GB or more; websites can’t see past 8",
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <>
      <ul className="space-y-2">
        <Need ok={pc.os.ok} detail={pc.os.ok === "unknown" ? `This is ${pc.os.label}. Chrome knows whether it counts.` : `This is ${pc.os.label}.`}>
          Windows 10 or 11, macOS 13 or later, Linux, or a Chromebook Plus
        </Need>
        <Need ok="unknown" detail="Websites can’t see your disk. Check the free space in your computer’s storage settings.">
          At least 22 GB free on the drive Chrome uses
        </Need>
      </ul>
      <p className="mb-2 mt-3">And one of these two:</p>
      <ul className="space-y-2">
        <Need
          ok="unknown"
          detail={
            !pc.gpu
              ? "Websites can’t see your graphics card’s memory."
              : BUILT_IN_GPU.test(pc.gpu)
                ? `Yours is ${pc.gpu}. That one is built into the processor and borrows the computer’s RAM, so it usually doesn’t count.`
                : `Yours is ${pc.gpu}. Websites can’t see how much memory it has, but its name will tell you.`
          }
        >
          A graphics card with more than 4 GB of memory
        </Need>
        <Need ok={cpuRoute} detail={cpuDetail ? `${cpuDetail[0].toUpperCase()}${cpuDetail.slice(1)}.` : undefined}>
          16 GB of RAM and at least 4 CPU cores
        </Need>
      </ul>
      {pc.os.ok === "fail" ? (
        <p className="mt-3">The operating system is what stops it here.</p>
      ) : cpuRoute === "fail" ? (
        <p className="mt-3">So this computer needs the graphics card route. If its card has 4 GB of memory or less, it can’t run the model.</p>
      ) : null}
    </>
  );
}

const STATE_WORD: Record<StepState, string> = { done: "done", todo: "needs you", busy: "in progress", blocked: "can’t be done here", waiting: "waiting for the step before" };

export function DeviceSetup() {
  const status = useAiStatus();
  const [info, setInfo] = useState<BrowserInfo | null>(null);
  const [pc, setPc] = useState<ComputerInfo | null>(null);
  const [test, setTest] = useState<{ state: "idle" | "running" | "ok" | "error"; text?: string; ms?: number; error?: string }>({ state: "idle" });
  const [open, setOpen] = useState<boolean | null>(null);
  const abort = useRef<AbortController | null>(null);
  const { recheck } = status;

  const readComputer = useCallback(() => {
    computerInfo().then(setPc, () => setPc(null));
  }, []);

  const refresh = useCallback(() => {
    setInfo(browserInfo());
    readComputer();
    recheck();
  }, [recheck, readComputer]);

  // Read the browser after mount, and again whenever the learner comes back to this tab
  useEffect(() => {
    // navigator is only readable in the browser
    setInfo(browserInfo());
    readComputer();
    const onBack = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onBack);
    return () => {
      document.removeEventListener("visibilitychange", onBack);
      abort.current?.abort();
    };
  }, [refresh, readComputer]);

  const runTest = async () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    const timeout = setTimeout(() => ctl.abort(), 90_000);
    setTest({ state: "running" });
    try {
      const r = await tryDeviceModel(TEST_QUESTION, ctl.signal);
      if (!ctl.signal.aborted) setTest({ state: "ok", text: r.text, ms: r.ms });
    } catch (e) {
      if (abort.current === ctl) setTest({ state: "error", error: ctl.signal.aborted ? "It took too long to answer. Try again; the first answer after a restart is the slowest." : e instanceof Error ? e.message : "It didn’t answer." });
    } finally {
      clearTimeout(timeout);
    }
  };

  if (!info) return null;
  const d = status.device;
  const pct = status.progress === null ? null : Math.round(status.progress * 100);

  // 1. Browser
  let browser: Step;
  if (info.promptApi) browser = { title: "Browser", state: "done", note: info.chrome ? `Chrome ${info.version} has built-in AI.` : "This browser has built-in AI." };
  else if (info.mobile) browser = { title: "Browser", state: "blocked", note: "Phones and tablets can’t run the built-in model yet. Open Scholia in Chrome on a computer to use it." };
  else if (!info.chrome)
    browser = {
      title: "Browser",
      state: "todo",
      note: "This browser has no built-in AI.",
      body: <p>Open Scholia in Google Chrome on a Windows, Mac or Linux computer, or a Chromebook Plus. Everything you’ve made comes with you once you sign in.</p>,
    };
  else if (info.version && info.version < MIN_CHROME)
    browser = {
      title: "Browser",
      state: "todo",
      note: `You have Chrome ${info.version}; built-in AI needs Chrome ${MIN_CHROME} or later.`,
      body: (
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Open a new tab and paste <ChromeAddress url="chrome://settings/help" />
          </li>
          <li>Let Chrome finish updating, then press Relaunch.</li>
          <li>Come back to this page. It checks again by itself.</li>
        </ol>
      ),
    };
  else
    browser = {
      title: "Browser",
      state: "todo",
      note: `${info.version ? `Chrome ${info.version}` : "This Chrome"} is new enough, but built-in AI is switched off.`,
      body: (
        <>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Open a new tab and paste <ChromeAddress url="chrome://flags/#prompt-api-for-gemini-nano" /> It jumps straight to “Prompt API for Gemini Nano”.
          </li>
          <li>If it says Default or Disabled, set it to Enabled.</li>
          <li>Press Relaunch at the bottom, then come back here.</li>
        </ol>
        <p className="mt-2 text-gray-500 dark:text-gray-400">On a work or school computer, your administrator may have turned it off.</p>
        </>
      ),
    };

  // 2. This computer (Chrome's own verdict: "unavailable" means the hardware, disk or a policy says no)
  let computer: Step;
  if (browser.state !== "done") computer = { title: "This computer", state: "waiting" };
  else if (d === "checking") computer = { title: "This computer", state: "busy", note: "Asking Chrome whether this computer can run it…" };
  else if (d === "unavailable")
    computer = {
      title: "This computer",
      state: "blocked",
      note: "Chrome says this computer can’t run the model right now. Scholia keeps using the cloud.",
      body: (
        <>
          <p className="mb-2">What it needs, checked where a website is allowed to look:</p>
          <ComputerNeeds pc={pc} />
          <p className="mt-3">
            For Chrome’s own verdict on each line, paste <ChromeAddress url="chrome://on-device-internals" />
          </p>
          <p className="mb-1.5 mt-4 font-medium text-brand-dark dark:text-white">Meets all of these? Check one setting</p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>
              Paste <ChromeAddress url="chrome://flags/#optimization-guide-on-device-model" /> It opens “Enables optimization guide on device”.
            </li>
            <li>It should say Default or Enabled. If it says Disabled, change it, press Relaunch, then come back here.</li>
          </ol>
          <p className="mt-2 text-gray-500 dark:text-gray-400">
            Skip the “BypassPerfRequirement” choice. It forces the model onto a computer Chrome judged too slow, so answers crawl or fail. On a work or school computer, your administrator may have turned the model off.
          </p>
        </>
      ),
    };
  else computer = { title: "This computer", state: "done", note: `${info.os || "This computer"} meets the model’s needs.` };

  // 3. Download
  let download: Step;
  if (computer.state !== "done") download = { title: "Download the model", state: "waiting" };
  else if (d === "available") download = { title: "Download the model", state: "done", note: "Gemini Nano is on this computer." };
  else if (d === "downloading")
    download = {
      title: "Download the model",
      state: "busy",
      note: pct === null ? "Chrome is downloading it. Keep this tab open or come back later; it carries on either way." : `Downloading… ${pct}%`,
      body:
        pct === null ? undefined : (
          <div role="progressbar" aria-label="Gemini Nano download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-gray-200 dark:bg-surface-container-high">
              <div className="h-full origin-left rounded-full bg-brand-primary transition-transform duration-300" style={{ transform: `scaleX(${pct / 100})` }} />
            </div>
            <p className="mt-1.5">You can keep studying. Scholia uses the cloud until it’s done.</p>
          </div>
        ),
    };
  else
    download = {
      title: "Download the model",
      state: "todo",
      note: "One download of a few gigabytes. Chrome keeps it for every site that uses built-in AI.",
      body: (
        <>
          <p className="mb-3">Use Wi-Fi or another connection without a data limit. It takes a few minutes, and you can keep studying meanwhile.</p>
          <button type="button" className={PRIMARY_BTN} onClick={status.download}>
            Download Gemini Nano
          </button>
          {status.downloadError && <p className="mt-2 text-red-600 dark:text-red-400">The download didn’t start: {status.downloadError}</p>}
        </>
      ),
    };

  // 4. Try it: a real answer from the model, timed
  let tryIt: Step;
  if (download.state !== "done") tryIt = { title: "Try it", state: "waiting" };
  else if (test.state === "ok")
    tryIt = {
      title: "Try it",
      state: "done",
      note: `Answered on this computer in ${((test.ms || 0) / 1000).toFixed(1)} s. Nothing went to the cloud.`,
      body: <blockquote className="rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-brand-dark dark:border-surface-container-high dark:bg-surface-container-high dark:text-white">{test.text}</blockquote>,
    };
  else
    tryIt = {
      title: "Try it",
      state: test.state === "running" ? "busy" : "todo",
      note: test.state === "running" ? "Gemini Nano is thinking. The first answer after a restart takes longest." : "Ask the model one question to make sure it works here.",
      body: (
        <>
          <p className="mb-3">“{TEST_QUESTION}”</p>
          <button type="button" className={PRIMARY_BTN} onClick={runTest} disabled={test.state === "running"}>
            {test.state === "running" ? "Waiting for the answer…" : test.state === "error" ? "Ask again" : "Ask Gemini Nano"}
          </button>
          {test.state === "error" && <p className="mt-2 text-red-600 dark:text-red-400">{test.error}</p>}
        </>
      ),
    };

  const steps = [browser, computer, download, tryIt];
  const ready = download.state === "done";
  const shown = open ?? !ready;
  const current = steps.findIndex((s) => s.state !== "done");

  return (
    <div className="mt-5 border-t border-gray-100 pt-4 dark:border-surface-container-high">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="set-label flex-1">{ready ? "Running on this computer" : "Get it running on this computer"}</p>
        {shown && (
          <button type="button" className="rounded text-sm font-medium text-brand-primary underline-offset-4 hover:underline dark:text-indigo-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary" onClick={refresh}>
            Check again
          </button>
        )}
        <button type="button" className={`${OUTLINE_BTN} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary`} aria-expanded={shown} aria-controls="device-setup-steps" onClick={() => setOpen(!shown)}>
          {shown ? "Hide steps" : ready ? "Show steps" : "Set up"}
        </button>
      </div>

      {shown && (
        <ol id="device-setup-steps" className="mt-4">
          {steps.map((s, i) => {
            const last = i === steps.length - 1;
            const expanded = s.body && (i === current || s.state === "blocked" || (s.state === "done" && i === 3));
            return (
              <li key={s.title} className="relative flex gap-3 pb-5 last:pb-0" aria-current={i === current ? "step" : undefined}>
                {!last && <span className={`absolute left-[13px] top-7 bottom-0 w-0.5 ${s.state === "done" ? "bg-brand-primary" : "bg-gray-200 dark:bg-surface-container-high"}`} aria-hidden />}
                <Marker n={i + 1} state={s.state} />
                <div className="min-w-0 flex-1 pt-0.5">
                  <p className={`text-sm font-medium ${s.state === "waiting" ? "text-gray-400 dark:text-gray-500" : "text-brand-dark dark:text-white"}`}>
                    {s.title}
                    <span className="sr-only">, {STATE_WORD[s.state]}</span>
                  </p>
                  {s.note && <p className="set-help">{s.note}</p>}
                  {expanded && <div className="mt-2.5 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">{s.body}</div>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
