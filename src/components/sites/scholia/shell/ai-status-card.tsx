"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AiStatus, StatusTone } from "@/types";
import { useAiStatus } from "@/hooks/use-ai-status";
import { ChipIcon, CloudIcon, GlobeIcon } from "@/components/sites/scholia/icons";

/**
 * Sidebar "AI status": the on-device model, the cloud and the internet connection, with the one in use.
 * Open sidebar: a section like Study tools (AiStatusSection), each row opening Settings > AI.
 * Collapsed sidebar: three dots at the bottom (AiStatusRail) that open the full status beside it.
 */

const DEVICE: Record<string, [string, StatusTone]> = {
  available: ["Ready", "st-ok"],
  downloading: ["Downloading", "st-busy"],
  downloadable: ["Not downloaded", "st-busy"],
  unavailable: ["Not available", "st-off"],
  unsupported: ["Not supported", "st-off"],
  checking: ["Checking…", "st-off"],
};
const USING: Record<AiStatus["using"], string> = { device: "Using on-device", cloud: "Using cloud", none: "Paused" };

function Badge({ label, tone }: { label: string; tone: StatusTone }) {
  return (
    <span className={`st-badge ${tone}`}>
      <span className="st-dot" />
      {label}
    </span>
  );
}

function Dot({ tone }: { tone: StatusTone }) {
  return (
    <span className={`st-badge ${tone}`} style={{ margin: 0 }}>
      <span className="st-dot" style={{ width: 7, height: 7 }} />
    </span>
  );
}

type Row = [name: string, icon: typeof ChipIcon, label: string, tone: StatusTone];

/** The three rows: the model in the browser, the cloud model, and the internet connection the cloud needs. */
function statusRows(s: AiStatus): Row[] {
  const [word, dTone] = DEVICE[s.device] || DEVICE.unavailable;
  // While Gemini Nano downloads, how far it has got (Chrome reports it once a page follows the download)
  const dLabel = s.device === "downloading" && s.progress !== null ? `${word} ${Math.floor(s.progress * 100)}%` : word;
  return [
    ["On-device", ChipIcon, dLabel, dTone],
    ["Cloud", CloudIcon, s.cloud[0], s.cloud[1]],
    ["Internet", GlobeIcon, s.online ? "Connected" : "Offline", s.online ? "st-ok" : "st-bad"],
  ];
}

/** The open sidebar's "AI status" section, under Study tools. */
export function AiStatusSection({ onNavigate }: { onNavigate?: () => void }) {
  const s = useAiStatus();
  const usingText = USING[s.using];
  const rows = statusRows(s);
  return (
    <div className="sb-section">
      <div className="sb-heading st-heading">
        AI status
        <span className="st-using">{usingText}</span>
      </div>
      {rows.map(([name, Icon, label, tone]) => (
        <Link key={name} href="/settings/#ai" className="sb-item w-full" title={`${name}: ${label}. Open AI & inference settings.`} onClick={onNavigate}>
          <Icon aria-hidden="true" />
          <span className="sb-label">{name}</span>
          <Badge label={label} tone={tone} />
        </Link>
      ))}
    </div>
  );
}

/** The collapsed sidebar's status: two dots that open the full status beside the rail, with a link to the settings. */
export function AiStatusRail({ onNavigate }: { onNavigate?: () => void }) {
  const s = useAiStatus();
  const usingText = USING[s.using];
  const rows = statusRows(s);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Close on a click outside or Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button type="button" className="st-card" title={`AI status: ${usingText}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="st-compact">
          {rows.map(([name, , , tone]) => (
            <Dot key={name} tone={tone} />
          ))}
        </span>
      </button>
      {open && (
        <div className="st-pop" role="dialog" aria-label="AI status">
          <div className="st-head">
            <span className="st-title">AI status</span>
            <span className="st-using">{usingText}</span>
          </div>
          {rows.map(([name, Icon, label, tone]) => (
            <div key={name} className="st-row">
              <Icon />
              <span>{name}</span>
              <Badge label={label} tone={tone} />
            </div>
          ))}
          <Link
            href="/settings/#ai"
            className="st-pop-link"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
          >
            AI settings
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </Link>
        </div>
      )}
    </div>
  );
}
