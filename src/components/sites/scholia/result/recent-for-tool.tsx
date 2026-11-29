"use client";

import Link from "next/link";
import type { ToolMode } from "@/types";
import { itemPath, PATHS } from "@/lib/routes";
import { LIBRARY_TYPES, timeAgo, useLibrary } from "@/lib/library";
import { TOOL_ICONS } from "@/components/sites/scholia/icons";

const SHOW = 3;

/** The empty tool page's "pick up where you left off": the latest few of this kind, each opening at its own link */
export function RecentForTool({ tool }: { tool: ToolMode }) {
  const all = useLibrary().filter((x) => x.type === tool);
  if (!all.length) return null;
  const Icon = TOOL_ICONS[tool];
  const type = LIBRARY_TYPES[tool];

  return (
    <section className="mt-8 w-full max-w-md text-left" aria-labelledby={`recent-${tool}`}>
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h3 id={`recent-${tool}`} className="text-sm font-medium text-brand-dark dark:text-white">
          Your recent {type.plural.toLowerCase()}
        </h3>
        {all.length > SHOW && (
          <Link href={PATHS.library} className="text-xs font-medium text-brand-primary hover:underline dark:text-indigo-300">
            See all {all.length}
          </Link>
        )}
      </div>
      <ul className="divide-y divide-gray-200 overflow-hidden rounded-lg border border-gray-200 bg-white dark:divide-surface-container-high dark:border-surface-container-high dark:bg-surface-container">
        {all.slice(0, SHOW).map((x) => (
          <li key={x.id}>
            <Link
              href={itemPath(tool, x.id)}
              className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-hidden dark:hover:bg-surface-container-high dark:focus-visible:bg-surface-container-high"
            >
              <Icon className="h-5 w-5 shrink-0 text-brand-primary dark:text-indigo-300" strokeWidth="1.75" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-brand-dark dark:text-white">{x.title}</span>
                <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                  {x.meta}
                  {x.progress !== null ? ` · ${x.progress}% done` : ""} · {timeAgo(x.savedAt)}
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium text-gray-500 group-hover:text-brand-primary dark:text-gray-400 dark:group-hover:text-indigo-300">{type.action}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
