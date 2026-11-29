import type { ReactNode } from "react";

/** Home's faint study doodles, as a small cluster in the header of the other pages, so every page shares Home's look */
const ICONS: { top: string; right: string; size: number; delay: string; d: ReactNode }[] = [
  {
    top: "16px",
    right: "31%",
    size: 34,
    delay: "0.2s",
    d: (
      <>
        <path d="M21.42 10.922a2 2 0 0 0-.019-3.838L12.83 4.34a2 2 0 0 0-1.66 0L2.6 7.08a2 2 0 0 0 0 3.832l8.57 2.744a2 2 0 0 0 1.66 0z" />
        <path d="M22 10v6" />
        <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
      </>
    ),
  },
  {
    top: "104px",
    right: "36%",
    size: 26,
    delay: "0.5s",
    d: (
      <>
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
      </>
    ),
  },
  {
    top: "52px",
    right: "43%",
    size: 24,
    delay: "0.35s",
    d: (
      <>
        <line x1="9" x2="9" y1="4" y2="20" />
        <path d="M4 7c0-1.7 1.3-3 3-3h13" />
        <path d="M18 20c-1.7 0-3-1.3-3-3V4" />
      </>
    ),
  },
  {
    top: "128px",
    right: "29%",
    size: 28,
    delay: "0.6s",
    d: (
      <>
        <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
        <path d="M9 18h6" />
        <path d="M10 22h4" />
      </>
    ),
  },
  {
    top: "20px",
    right: "48%",
    size: 22,
    delay: "0.45s",
    d: (
      <>
        <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
      </>
    ),
  },
];

/** For pages with a centred header: the same doodles in the side gutters, as on Home */
const GUTTERS = ["10%", "6%", "16%", "84%", "90%"];

export function PageMotif({ centered = false }: { centered?: boolean }) {
  return (
    <div className="page-motif" aria-hidden="true">
      {ICONS.map((ic, i) => (
        <svg
          key={i}
          className="page-motif-icon"
          style={{ top: ic.top, right: centered ? GUTTERS[i] : ic.right, animationDelay: ic.delay }}
          width={ic.size}
          height={ic.size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {ic.d}
        </svg>
      ))}
    </div>
  );
}
