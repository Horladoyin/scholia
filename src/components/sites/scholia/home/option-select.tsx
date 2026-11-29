"use client";

import { useEffect, useRef, useState } from "react";
import type { ToolOption } from "./home-data";

/** One composer option ("Level: All Levels") as a small listbox: click or keyboard, one open at a time. */
export function OptionSelect({ option, value, open, onOpen, onClose, onChoose }: { option: ToolOption; value: string; open: boolean; onOpen: () => void; onClose: () => void; onChoose: (v: string) => void }) {
  const [active, setActive] = useState(-1);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Opening highlights the current value
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setActive(option.values.indexOf(value));
  }, [open, option.values, value]);
  useEffect(() => {
    if (open && active >= 0) (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function choose(v: string) {
    onChoose(v);
    onClose();
    btnRef.current?.focus();
  }

  return (
    <div
      className={`opt${open ? " open" : ""}`}
      onKeyDown={(e) => {
        const n = option.values.length;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (!open) return onOpen();
          setActive((i) => (e.key === "ArrowDown" ? Math.min(n - 1, i + 1) : Math.max(0, i - 1)));
        } else if ((e.key === "Enter" || e.key === " ") && open) {
          e.preventDefault();
          if (option.values[active]) choose(option.values[active]);
        } else if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          btnRef.current?.focus();
        } else if (e.key === "Tab" && open) onClose();
      }}
    >
      <button ref={btnRef} type="button" className="opt-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={`${option.label}: ${value}`} onClick={() => (open ? onClose() : onOpen())}>
        <span className="opt-k">{option.label}:</span>
        <span className="opt-v">{value}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <ul ref={listRef} className="opt-menu" role="listbox" aria-label={option.label}>
        {option.values.map((v, i) => (
          <li key={v} role="option" aria-selected={v === value} className={i === active ? "active" : undefined} onMouseOver={() => setActive(i)} onClick={() => choose(v)}>
            <span>{v}</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}
