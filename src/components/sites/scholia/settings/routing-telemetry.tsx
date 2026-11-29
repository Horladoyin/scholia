"use client";

import { useEffect, useState } from "react";
import type { LibraryItem } from "@/types";
import { keys, readJson } from "@/lib/storage";
import { Badge } from "./controls";

/**
 * Answers per day for the last 14 days, split by where they ran.
 * Sources: saved library items (by save date) plus this tab's study-chat answers (today).
 */

const DAYS = 14;

interface Day {
  date: Date;
  dev: number;
  cld: number;
}

function countDays(items: LibraryItem[]): Day[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days: Day[] = Array.from({ length: DAYS }, (_, i) => ({ date: new Date(today.getTime() - (DAYS - 1 - i) * 864e5), dev: 0, cld: 0 }));
  const add = (when: string | number, where: string) => {
    const d = new Date(when);
    d.setHours(0, 0, 0, 0);
    const idx = DAYS - 1 - Math.round((today.getTime() - d.getTime()) / 864e5);
    if (idx < 0 || idx >= DAYS) return;
    if (where === "device") days[idx].dev++;
    else if (where === "cloud") days[idx].cld++;
  };
  items.forEach((i) => add(i.savedAt, i.where));
  keys("session")
    .filter((k) => k.startsWith("scholia.chat."))
    .forEach((k) =>
      readJson<{ role: string; where?: string }[]>(k, [], "session").forEach((m) => {
        if (m.role === "ai" && m.where) add(Date.now(), m.where);
      }),
    );
  return days;
}

const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function RoutingTelemetry({ items, deviceOnly }: { items: LibraryItem[]; deviceOnly: boolean }) {
  // Dates and this tab's chat history only exist in the browser, so the chart fills in after the first render
  const [days, setDays] = useState<Day[] | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDays(countDays(items));
  }, [items, deviceOnly]);

  const dev = days ? days.reduce((n, d) => n + d.dev, 0) : 0;
  const cld = days ? days.reduce((n, d) => n + d.cld, 0) : 0;
  const total = dev + cld;
  const max = days ? Math.max(2, ...days.map((d) => d.dev + d.cld)) : 0;
  const top = days ? Math.ceil(max / 2) * 2 : 0; // even number so the middle gridline is a whole count

  return (
    <div className="set-card p-5 mb-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="set-label">{!days ? "Answers per day, last 14 days" : total ? `${Math.round((dev / total) * 100)}% on device over the last 14 days` : "No answers in the last 14 days yet"}</p>
          <p className="set-help">Each bar is one day, split by where the answers ran.</p>
        </div>
        {days && (
          <span className="shrink-0">
            {deviceOnly ? (
              <Badge className="bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300" dot="bg-emerald-500">
                On-device only
              </Badge>
            ) : (
              <Badge className="bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300" dot="bg-sky-500">
                Hybrid
              </Badge>
            )}
          </span>
        )}
      </div>
      <div className="mt-5 flex gap-2">
        <div className="tel-axis" aria-hidden="true">
          <span>{top}</span>
          <span>0</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="tel-chart" role="img" aria-label={days ? `Last ${DAYS} days: ${dev} answers on device, ${cld} in the cloud` : ""}>
            {days?.map((d) => {
              const n = d.dev + d.cld;
              const tip = `${fmt(d.date)}: ${d.dev} on device, ${d.cld} cloud`;
              return (
                <div key={d.date.getTime()} className="tel-day" title={tip}>
                  {!n && <span className="zero" />}
                  {d.cld > 0 && <span className="cld" style={{ height: `${(d.cld / top) * 100}%` }} />}
                  {d.dev > 0 && <span className="dev" style={{ height: `${(d.dev / top) * 100}%` }} />}
                </div>
              );
            })}
          </div>
          <div className="tel-days" aria-hidden="true">
            {days?.map((d, i) => (
              <span key={d.date.getTime()}>{i === DAYS - 1 ? "Today" : i % 3 === 1 ? d.date.getDate() : ""}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
          On device <b className="font-semibold text-brand-dark dark:text-white">{dev}</b>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-sky-500" />
          Cloud <b className="font-semibold text-brand-dark dark:text-white">{cld}</b>
        </span>
      </div>
    </div>
  );
}
