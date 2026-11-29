import type { ReactNode } from "react";

/** Small building blocks of the settings page (their look comes from the page styles: .set-row, .switch, .seg). */

export function Row({ label, help, helpId, children }: { label: ReactNode; help: ReactNode; helpId?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="min-w-0">
        <p className="set-label">{label}</p>
        <p id={helpId} className="set-help">
          {help}
        </p>
      </div>
      {children}
    </div>
  );
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button type="button" className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" className={String(v) === String(value) ? "on" : ""} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export const OUTLINE_BTN =
  "h-9 px-4 rounded-lg border border-gray-200 dark:border-surface-container-high text-sm font-medium text-brand-dark dark:text-white hover:bg-gray-50 dark:hover:bg-surface-container-high transition-colors";

export function Badge({ className, dot, children }: { className: string; dot: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${className}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {children}
    </span>
  );
}
