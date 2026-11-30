"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * The site's dropdown, used in place of the browser's <select>: a field-style button and the same menu as the
 * composer's options (indigo outline, tick on the chosen item, the sidebar's scrollbar). Click or keyboard.
 */
export function SiteSelect<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled = false,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  /** The accessible name of the control */
  label: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const current = options.find(([v]) => v === value)?.[1] ?? options[0]?.[1] ?? "";

  // Opening highlights the chosen item and keeps it in view
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setActive(options.findIndex(([v]) => v === value));
  }, [open, options, value]);
  useEffect(() => {
    if (open && active >= 0) (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  // A click anywhere else closes it
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function choose(v: T) {
    onChange(v);
    setOpen(false);
    btnRef.current?.focus();
  }

  return (
    <div
      ref={wrapRef}
      className={`dd${open ? " open" : ""}`}
      onKeyDown={(e) => {
        const n = options.length;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (!open) return setOpen(true);
          setActive((i) => (e.key === "ArrowDown" ? Math.min(n - 1, i + 1) : Math.max(0, i - 1)));
        } else if (e.key === "Home" && open) {
          e.preventDefault();
          setActive(0);
        } else if (e.key === "End" && open) {
          e.preventDefault();
          setActive(n - 1);
        } else if ((e.key === "Enter" || e.key === " ") && open) {
          e.preventDefault();
          if (options[active]) choose(options[active][0]);
        } else if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          btnRef.current?.focus();
        } else if (e.key === "Tab" && open) setOpen(false);
      }}
    >
      <button
        ref={btnRef}
        type="button"
        className="dd-btn"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${label}: ${current}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="dd-v">{current}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <ul ref={listRef} id={listId} className="dd-menu" role="listbox" aria-label={label}>
        {options.map(([v, text], i) => (
          <li key={v} role="option" aria-selected={v === value} className={i === active ? "active" : undefined} onMouseOver={() => setActive(i)} onClick={() => choose(v)}>
            <span>{text}</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}
