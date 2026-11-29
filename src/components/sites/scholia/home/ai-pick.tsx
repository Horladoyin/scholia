"use client";

import { useEffect, useRef, useState } from "react";

/** Where the user wants a request to run: "auto" is Hybrid: Firebase AI Logic decides (device first, cloud fallback) */
export type AiPick = "auto" | "device" | "cloud";

export const AI_PICK_KEY = "scholia.ai.pick";

interface Choice {
  value: AiPick;
  label: string;
  note: string;
  /** Why it can't be picked right now ("" when it can) */
  blocked: string;
}

/** The composer's AI pill: shows where the request will run, and opens a menu to choose Hybrid, On-device or Cloud. */
export function AiPicker({ pick, where, tip, deviceBlock, cloudBlock, onPick }: { pick: AiPick; where: "On-device" | "Cloud" | "Paused"; tip: string; deviceBlock: string; cloudBlock: string; onPick: (p: AiPick) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);

  const choices: Choice[] = [
    { value: "auto", label: "Hybrid", note: "On your device when it can, the cloud when it can’t.", blocked: "" },
    { value: "device", label: "On-device", note: "Gemini Nano in your browser. Nothing leaves this device.", blocked: deviceBlock },
    { value: "cloud", label: "Cloud", note: "Gemini in the cloud, through Firebase.", blocked: cloudBlock },
  ];

  // Close on a click outside
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) itemRefs.current[active]?.focus();
  }, [open, active]);

  function show() {
    setActive(Math.max(0, choices.findIndex((c) => c.value === pick)));
    setOpen(true);
  }
  function hide(focusButton = true) {
    setOpen(false);
    if (focusButton) btnRef.current?.focus();
  }
  function choose(c: Choice) {
    if (c.blocked) return;
    onPick(c.value);
    hide();
  }
  // Arrow keys move between the choices that can be picked
  function step(dir: 1 | -1) {
    const n = choices.length;
    for (let k = 1; k <= n; k++) {
      const i = (active + dir * k + n) % n;
      if (!choices[i].blocked) return setActive(i);
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`ai-status group relative font-sans${open ? " open" : ""}`}
      onKeyDown={(e) => {
        if (!open) {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
          return;
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          step(e.key === "ArrowDown" ? 1 : -1);
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (choices[active]) choose(choices[active]);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          hide();
        } else if (e.key === "Tab") hide(false);
      }}
    >
      <button ref={btnRef} type="button" className="ai-status-pill" aria-haspopup="menu" aria-expanded={open} aria-label={`AI: ${where}${pick === "auto" ? ", hybrid" : ""}. ${tip} Choose where it runs.`} onClick={() => (open ? hide() : show())}>
        <span className="ai-status-icon">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {where === "Cloud" ? (
              <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
            ) : (
              <>
                <rect width="16" height="16" x="4" y="4" rx="2" />
                <rect width="6" height="6" x="9" y="9" rx="1" />
                <path d="M15 2v2" />
                <path d="M15 20v2" />
                <path d="M2 15h2" />
                <path d="M2 9h2" />
                <path d="M20 15h2" />
                <path d="M20 9h2" />
                <path d="M9 2v2" />
                <path d="M9 20v2" />
              </>
            )}
          </svg>
        </span>
        <span className="ai-status-text">{where}</span>
        <svg className="ai-status-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {/* Hover card: why it runs there (hidden while the menu is open) */}
      <span role="tooltip" className="ai-status-tip">
        <span className="block text-[13px] font-semibold text-brand-dark dark:text-white mb-1">Hybrid AI{pick === "auto" ? "" : `, ${pick === "device" ? "on-device" : "cloud"} picked`}</span>
        <span className="block text-xs leading-relaxed text-gray-500 dark:text-gray-400">{tip}</span>
      </span>
      <ul className="ai-pick-menu" role="menu" aria-label="Where the AI runs">
        {choices.map((c, i) => (
          <li
            key={c.value}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            role="menuitemradio"
            aria-checked={c.value === pick}
            aria-disabled={!!c.blocked || undefined}
            tabIndex={-1}
            className={i === active ? "active" : undefined}
            onMouseEnter={() => !c.blocked && setActive(i)}
            onClick={() => choose(c)}
          >
            <span className="ai-pick-text">
              <span className="ai-pick-label">{c.label}</span>
              <span className="ai-pick-note">{c.blocked || c.note}</span>
            </span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}
