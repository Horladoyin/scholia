"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Settings, Theme, ToolMode } from "@/types";
import { useAiStatus } from "@/hooks/use-ai-status";
import { useAuth } from "@/hooks/use-auth";
import { GoogleButton } from "@/components/sites/scholia/auth/sign-in-dialog";
import { useSettings } from "@/hooks/use-settings";
import { useTheme } from "@/hooks/use-theme";
import { useStopVoiceOnLeave, useVoice } from "@/hooks/use-voice";
import { DEFAULT_GEMINI_VOICE, GEMINI_VOICES, isGeminiVoice } from "@/lib/ai/tts";
import { clearLibrary, LIBRARY_TYPES, TOOL_ORDER, useLibrary } from "@/lib/library";
import { ChipIcon, GraduationCapIcon, UserIcon } from "@/components/sites/scholia/icons";
import { Avatar } from "@/components/sites/scholia/shell/account-menu";
import { Badge, OUTLINE_BTN, Row, Segmented, Switch } from "./controls";
import { RoutingTelemetry } from "./routing-telemetry";
import { DeviceSetup } from "./device-setup";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";

type Section = "general" | "ai" | "study" | "data" | "account";
const SECTIONS: Section[] = ["general", "ai", "study", "data", "account"];

const NAV: [Section, string, ReactNode][] = [
  [
    "general",
    "General",
    <svg key="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>,
  ],
  ["ai", "AI & inference", <ChipIcon key="i" aria-hidden={undefined} />],
  ["study", "Study", <GraduationCapIcon key="i" aria-hidden={undefined} />],
  [
    "data",
    "Data & storage",
    <svg key="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M3 5v14a9 3 0 0 0 18 0V5" />
      <path d="M3 12a9 3 0 0 0 18 0" />
    </svg>,
  ],
  ["account", "Account", <UserIcon key="i" aria-hidden={undefined} />],
];

const THEME_CARDS: { key: Theme; label: string; box: string; side: string; line: string }[] = [
  { key: "light", label: "Light", box: "bg-gray-50", side: "bg-gray-200", line: "bg-gray-300" },
  { key: "dark", label: "Dark", box: "bg-[#121414]", side: "bg-[#0d0f0f]", line: "bg-[#3a3c3c]" },
  { key: "system", label: "Auto", box: "bg-gradient-to-r from-gray-50 to-[#121414]", side: "bg-gradient-to-b from-gray-200 to-[#0d0f0f]", line: "bg-gray-400" },
];

// Built-in model card, by availability
const MODEL: Record<string, [string, string, string, string]> = {
  available: ["Ready", "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300", "bg-emerald-500", "The AI model built into your browser is downloaded and ready. Study tools run on this device, so your notes stay private and work offline."],
  downloading: ["Downloading", "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300", "bg-amber-500", "Your browser is downloading its built-in AI model. Until it finishes, Scholia uses the cloud."],
  downloadable: ["Not downloaded", "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300", "bg-amber-500", "Your browser supports a built-in AI model, but it isn’t downloaded yet. Download it below (once, a large download), or it downloads the first time a study tool needs it. Until then Scholia uses the cloud."],
  unavailable: ["Not available", "bg-gray-100 dark:bg-surface-container-high text-gray-600 dark:text-gray-400", "bg-gray-400", "Your browser has built-in AI, but this device can’t run the model, so Scholia uses the cloud. It needs 22 GB of free disk space and either a GPU with more than 4 GB of memory or 16 GB of RAM with 4 CPU cores. A work policy can also turn it off."],
  unsupported: ["Not supported", "bg-gray-100 dark:bg-surface-container-high text-gray-600 dark:text-gray-400", "bg-gray-400", "This browser doesn’t have built-in AI, so Scholia uses the cloud. It needs Google Chrome 148 or later on Windows, macOS, Linux or a Chromebook Plus. The steps below show what to change."],
};

const STORE_COLORS: Record<ToolMode, string> = { learn: "#f59e0b", summary: "#0ea5e9", quiz: "#f43f5e", flashcards: "#10b981" };
const fmtBytes = (b: number) => (b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");

function SectionBlock({ id, current, title, children }: { id: Section; current: Section; title: string; children: ReactNode }) {
  return (
    <section id={`sec-${id}`} className={`set-section${current === id ? " on" : ""}`} aria-labelledby={`h-${id}`}>
      <h2 id={`h-${id}`} className="mb-4 text-lg font-semibold text-brand-dark dark:text-white">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SettingsView() {
  const { settings, set, reset } = useSettings();
  const { theme, setTheme } = useTheme();
  const status = useAiStatus();
  const voice = useVoice();
  const { user, logout } = useAuth();
  useStopVoiceOnLeave();

  const [section, setSection] = useState<Section>("general");
  const [savedVisible, setSavedVisible] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const items = useLibrary();

  // Section from the URL: #general, #ai, #study, #data, #account
  useEffect(() => {
    const show = () => {
      const id = location.hash.slice(1) as Section;
      setSection(SECTIONS.includes(id) ? id : "general");
      setSavedVisible(false);
    };
    show();
    window.addEventListener("hashchange", show);
    return () => {
      window.removeEventListener("hashchange", show);
      clearTimeout(noteTimer.current);
    };
  }, []);

  function saved() {
    setSavedVisible(true);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setSavedVisible(false), 1200);
  }
  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    set(key, value);
    saved();
  }

  // Read aloud: Gemini voices through Firebase AI Logic (cloud only)
  const noVoices = !voice.enabled;
  const selectedVoice = isGeminiVoice(settings.ttsVoice) ? settings.ttsVoice : "";
  const sampleOn = voice.current === "sample";
  function playSample() {
    if (sampleOn) return voice.stop();
    voice.speak("sample", `Hi, I’m ${selectedVoice || DEFAULT_GEMINI_VOICE}. This is how your flashcards, quizzes and summaries will sound.`);
  }

  // Storage used by the library on this device
  const perType = TOOL_ORDER.map((t) => ({ t, b: items.filter((i) => i.type === t).reduce((n, i) => n + JSON.stringify(i).length, 0) }));
  const totalBytes = perType.reduce((n, x) => n + x.b, 0);

  function exportLibrary() {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), items }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "scholia-library.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const model = MODEL[status.device];

  return (
    <div className="bg-main-wrapper min-h-full">
      <PageMotif />
      <main className="w-full relative z-10 py-10">
        <div className="mx-auto w-full max-w-5xl px-4 md:px-8">
          <h1 className="mb-1 text-[2rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">Settings</h1>
          <p className="mb-8 text-gray-500 dark:text-gray-400">Choose how Scholia looks, studies with you and stores your work.</p>
          <div className="flex flex-col md:flex-row gap-6 md:gap-10">
            {/* Section nav */}
            <nav className="set-nav md:w-52 shrink-0 flex md:flex-col gap-1 overflow-x-auto no-scrollbar -mx-1 px-1" aria-label="Settings sections">
              {NAV.map(([id, label, icon]) => (
                <a key={id} href={`#${id}`} className={section === id ? "active" : undefined}>
                  {icon}
                  <span>{label}</span>
                </a>
              ))}
            </nav>

            <div className="flex-1 min-w-0">
              {/* General */}
              <SectionBlock id="general" current={section} title="General">
                <div className="set-card p-5 mb-5">
                  <p className="set-label mb-3">Theme</p>
                  <div className="flex gap-3">
                    {THEME_CARDS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        className={`theme-card${theme === c.key ? " on" : ""}`}
                        onClick={() => {
                          setTheme(c.key);
                          saved();
                        }}
                      >
                        <div className={`h-16 rounded-lg overflow-hidden flex ${c.box}`}>
                          <div className={`w-1/3 ${c.side}`} />
                          <div className="flex-1 p-2 space-y-1.5">
                            <div className={`h-1.5 w-3/4 rounded-sm ${c.line}`} />
                            <div className={`h-1.5 w-1/2 rounded-sm ${c.line}`} />
                            <div className="h-3 w-full rounded-sm bg-brand-primary/70" />
                          </div>
                        </div>
                        <p className="px-1 pt-2 pb-0.5 text-sm font-medium text-brand-dark dark:text-white">{c.label}</p>
                      </button>
                    ))}
                  </div>
                  <p className="set-help mt-3">{"Auto matches your device's light or dark setting."}</p>
                </div>
                <div className="set-card">
                  <Row label="Language" help="The language Scholia uses for menus and answers.">
                    <select className="set-select" value={settings.language} onChange={(e) => update("language", e.target.value)}>
                      <option value="en">English</option>
                      <option value="fr">Français</option>
                      <option value="es">Español</option>
                      <option value="pt">Português</option>
                      <option value="de">Deutsch</option>
                      <option value="yo">Yorùbá</option>
                    </select>
                  </Row>
                  <Row label="Reduce motion" help="Turn off floating icons and other animations.">
                    <Switch on={settings.reduceMotion} label="Reduce motion" onChange={(v) => update("reduceMotion", v)} />
                  </Row>
                </div>
              </SectionBlock>

              {/* AI & inference */}
              <SectionBlock id="ai" current={section} title="AI & inference">
                <div className="set-card p-5 mb-5">
                  <div className="flex items-start gap-4">
                    <div className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0" style={{ background: "linear-gradient(135deg,#4F46E5,#10b981)" }}>
                      <ChipIcon width={22} height={22} aria-hidden={undefined} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="set-label">Built-in AI model</p>
                        {model ? (
                          <Badge className={model[1]} dot={model[2]}>
                            {model[0]}
                          </Badge>
                        ) : (
                          <Badge className="bg-gray-100 dark:bg-surface-container-high text-gray-500" dot="bg-gray-400">
                            Checking…
                          </Badge>
                        )}
                      </div>
                      <p className="set-help">{model ? model[3] : "Checking whether the AI built into your browser is available…"}</p>
                    </div>
                  </div>
                  <DeviceSetup />
                </div>
                <h3 className="mb-3 text-sm font-semibold text-brand-dark dark:text-white">Routing policy</h3>
                <div className="set-card mb-5">
                  <Row
                    label={
                      <span className="flex items-center gap-2">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand-primary">
                          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                        On-device only
                      </span>
                    }
                    help="Keep every lesson, summary, quiz and deck on this device. Gemini Nano in your browser writes them all, and nothing goes to the cloud, even when the model isn't ready. Turn it off to let Scholia use the cloud when your device can't do the job."
                  >
                    <Switch on={settings.deviceOnly} label="On-device only" onChange={(v) => update("deviceOnly", v)} />
                  </Row>
                </div>
                <div className="set-card p-5 mb-5">
                  <p className="set-label mb-3">How Scholia decides where to run</p>
                  <ol className="space-y-3">
                    <li className="flex gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center shrink-0">1</span>
                      <p className="set-help !mt-0">
                        <span className="font-medium text-brand-dark dark:text-white">On your device first.</span> When the built-in model is ready, your request is handled right here.
                      </p>
                    </li>
                    <li className="flex gap-3">
                      <span className="w-6 h-6 rounded-full bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center justify-center shrink-0">2</span>
                      {settings.deviceOnly ? (
                        <p className="set-help !mt-0">
                          <span className="font-medium text-brand-dark dark:text-white">Cloud is off.</span> On-device only is on, so nothing is sent to the cloud. If the built-in model isn’t available, study tools wait until
                          it is.
                        </p>
                      ) : (
                        <p className="set-help !mt-0">
                          <span className="font-medium text-brand-dark dark:text-white">Cloud when needed.</span> If the model isn’t available on this device, Scholia switches to the cloud automatically.
                        </p>
                      )}
                    </li>
                  </ol>
                </div>
                <h3 className="mb-3 text-sm font-semibold text-brand-dark dark:text-white">Routing telemetry</h3>
                <RoutingTelemetry items={items} deviceOnly={settings.deviceOnly} />
                <div className="set-card">
                  <Row label="Show where each answer ran" help={'Add an "On-device" or "Cloud" label to every answer.'}>
                    <Switch on={settings.showRunBadge} label="Show where each answer ran" onChange={(v) => update("showRunBadge", v)} />
                  </Row>
                </div>
              </SectionBlock>

              {/* Study */}
              <SectionBlock id="study" current={section} title="Study">
                <div className="set-card">
                  <Row label="Default tool" help="The tool that opens when you start a new session.">
                    <select className="set-select" value={settings.defaultTool} onChange={(e) => update("defaultTool", e.target.value as ToolMode)}>
                      {TOOL_ORDER.map((t) => (
                        <option key={t} value={t}>
                          {LIBRARY_TYPES[t].label}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <Row label="Show example prompts" help={'Show the "Try an example" cards on the home page.'}>
                    <Switch on={settings.showExamples} label="Show example prompts" onChange={(v) => update("showExamples", v)} />
                  </Row>
                </div>
                {/* Read aloud: Gemini voices through Firebase AI Logic; device voices offline */}
                <h3 className="mt-8 mb-3 text-sm font-semibold text-brand-dark dark:text-white">Read aloud</h3>
                <div className="set-card">
                  <Row label="Speaker buttons" help="Show a speaker on flashcards, quizzes and summaries.">
                    <Switch on={settings.readAloud} label="Speaker buttons" onChange={(v) => update("readAloud", v)} />
                  </Row>
                  <Row
                    label="Voice"
                    help={
                      !voice.supported
                        ? "Read aloud needs Firebase AI Logic set up, so it’s off."
                        : settings.deviceOnly
                          ? "Read aloud uses Gemini voices in the cloud, so it’s off while On-device only is on."
                          : !voice.online
                            ? "You’re offline. Gemini voices read aloud when you’re back online."
                            : "Natural Gemini voices. The text is sent to the cloud to be read."
                    }
                  >
                    <select
                      className="set-select"
                      aria-label="Voice"
                      disabled={noVoices}
                      value={selectedVoice}
                      onChange={(e) => {
                        voice.stop();
                        update("ttsVoice", e.target.value);
                      }}
                    >
                      <option value="">{`Auto (${DEFAULT_GEMINI_VOICE})`}</option>
                      {GEMINI_VOICES.map(([name, character]) => (
                        <option key={name} value={name}>
                          {`${name}, ${character}`}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <Row label="Speed" help="How fast the voice reads.">
                    <Segmented<number>
                      value={settings.ttsRate}
                      options={[
                        [0.8, "Slower"],
                        [1, "Normal"],
                        [1.25, "Faster"],
                      ]}
                      onChange={(v) => {
                        voice.stop();
                        update("ttsRate", v);
                      }}
                    />
                  </Row>
                  <Row label="Try it" help="Hear the voice and speed you picked.">
                    <button type="button" className={`set-test${sampleOn ? " on" : ""}`} disabled={noVoices} onClick={playSample}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5Z" />
                        <path d="M16 9a5 5 0 0 1 0 6" />
                        <path d="M19.4 18.4a9 9 0 0 0 0-12.8" />
                      </svg>
                      <span>{sampleOn ? "Stop" : "Play sample"}</span>
                    </button>
                  </Row>
                </div>
              </SectionBlock>

              {/* Data & storage */}
              <SectionBlock id="data" current={section} title="Data & storage">
                <div className="set-card p-5 mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <p className="set-label">Saved on this device</p>
                    <p className="text-sm tabular-nums text-gray-500 dark:text-gray-400">{`${items.length} items, ${fmtBytes(totalBytes)}`}</p>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 dark:bg-surface-container-high overflow-hidden flex">
                    <div className="h-full flex" style={{ width: `${Math.min(100, Math.max(3, totalBytes / 5e4))}%` }}>
                      {perType.map((x) => (
                        <div key={x.t} style={{ width: `${totalBytes ? (x.b / totalBytes) * 100 : 0}%`, background: STORE_COLORS[x.t] }} />
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                    {perType.map((x) => (
                      <span key={x.t} className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full" style={{ background: STORE_COLORS[x.t] }} />
                        {LIBRARY_TYPES[x.t].plural} <span className="text-gray-400 tabular-nums">{fmtBytes(x.b)}</span>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="set-card">
                  <Row label="Keep library available offline" help="Store your library so it opens without an internet connection.">
                    <Switch on={settings.keepOffline} label="Keep library available offline" onChange={(v) => update("keepOffline", v)} />
                  </Row>
                  <Row label="Export library" help="Download everything in your library as a file.">
                    <button type="button" className={OUTLINE_BTN} onClick={exportLibrary}>
                      Export
                    </button>
                  </Row>
                  <Row label="Reset settings" help="Put every setting back to its default.">
                    <button
                      type="button"
                      className={OUTLINE_BTN}
                      onClick={() => {
                        reset();
                        saved();
                      }}
                    >
                      Reset
                    </button>
                  </Row>
                  <Row label="Clear library" help={"Delete everything saved on this device. This can't be undone."}>
                    <button
                      type="button"
                      className="h-9 px-4 rounded-lg border border-red-200 dark:border-red-900/60 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                      onClick={() => setConfirmClear(true)}
                    >
                      Clear…
                    </button>
                  </Row>
                </div>
                {confirmClear && (
                  <div className="mt-4 set-card p-5 border-red-200 dark:border-red-900/60">
                    <p className="set-label">Clear your whole library?</p>
                    <p className="set-help">{"This deletes every saved session, summary, quiz and flashcard set on this device. It can't be undone."}</p>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        className="h-9 px-4 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors"
                        onClick={() => {
                          clearLibrary();
                          setConfirmClear(false);
                        }}
                      >
                        Clear library
                      </button>
                      <button type="button" className={OUTLINE_BTN} onClick={() => setConfirmClear(false)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </SectionBlock>

              {/* Account */}
              <SectionBlock id="account" current={section} title="Account">
                {user ? (
                  <div className="set-card">
                    <div className="set-row">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar user={user} big />
                        <div className="min-w-0">
                          <p className="set-label truncate">{user.name}</p>
                          <p className="set-help truncate">{user.email}</p>
                        </div>
                      </div>
                    </div>
                    <Row label="Sync" help="Your library is backed up and available on your other devices.">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        On
                      </span>
                    </Row>
                    <Row label="Log out" help="Your library stays saved on this device.">
                      <button type="button" className={OUTLINE_BTN} onClick={() => void logout()}>
                        Log out
                      </button>
                    </Row>
                  </div>
                ) : (
                  <div className="set-card p-6 text-center">
                    <span className="acct-avatar lg guest mx-auto mb-3">
                      <UserIcon width={20} height={20} aria-hidden={undefined} />
                    </span>
                    <p className="set-label">{"You're using Scholia as a guest"}</p>
                    <p className="set-help max-w-sm mx-auto">Everything works without an account and stays on this device. Sign in with Google to back up your library and use it on your other devices.</p>
                    <div className="mt-5 flex justify-center">
                      <GoogleButton />
                    </div>
                  </div>
                )}
              </SectionBlock>

              <p className={`mt-4 h-5 text-xs text-gray-400 transition-opacity ${savedVisible ? "opacity-100" : "opacity-0"}`}>Saved</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
