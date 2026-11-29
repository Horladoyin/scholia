"use client";

import { useState } from "react";
import type { LibraryItem } from "@/types";
import { LIBRARY_TYPES, timeAgo } from "@/lib/library";
import {
  ChipIcon,
  CloudIcon,
  DownloadIcon,
  TOOL_ICONS,
  TrashIcon,
} from "@/components/sites/scholia/icons";

export function LibraryCard({
  item,
  onOpen,
  onDelete,
}: {
  item: LibraryItem;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const t = LIBRARY_TYPES[item.type];
  /** Deleting can't be undone, so the card asks first */
  const [confirming, setConfirming] = useState(false);
  const TypeIcon = TOOL_ICONS[item.type];
  return (
    <div className="lib-card group bg-white dark:bg-surface-container border border-gray-100 dark:border-surface-container-high rounded-xl p-5 flex flex-col shadow-xs hover:shadow-md hover:border-brand-primary/40 transition-all">
      <div className="flex items-center justify-between">
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold ${t.chip}`}
        >
          <TypeIcon width={13} height={13} aria-hidden={undefined} />
          {t.label}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
          <DownloadIcon width={12} height={12} aria-hidden={undefined} />
          Works offline
        </span>
      </div>
      <h3 className="mt-3 font-serif text-[1.1rem] font-medium text-brand-dark dark:text-white line-clamp-1">
        {item.title}
      </h3>
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-gray-500 dark:text-gray-400">
        <span>{item.meta}</span>
        <span
          className="text-gray-400 dark:text-gray-500"
          suppressHydrationWarning
        >
          {timeAgo(item.savedAt)}
        </span>
      </p>
      {item.progress !== null && (
        <div className="mt-4">
          <div className="flex justify-between text-[11px] text-gray-400 mb-1">
            <span>Progress</span>
            <span className="tabular-nums">{item.progress}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-gray-100 dark:bg-surface-container-high overflow-hidden">
            <div
              className="h-full rounded-full bg-brand-primary"
              style={{ width: `${item.progress}%` }}
            />
          </div>
        </div>
      )}
      <div className="mt-auto pt-4">
        {confirming ? (
          <div
            className="pt-4 border-t border-gray-100 dark:border-surface-container-high flex items-center justify-between gap-3"
            role="group"
            aria-label={`Delete ${item.title}`}
            onKeyDown={(e) => e.key === "Escape" && setConfirming(false)}
          >
            <span className="text-sm text-gray-600 dark:text-gray-300">
              Delete this {t.label.toLowerCase()}?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                autoFocus
                className="px-3 py-1.5 rounded-md text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-surface-container-high transition-colors"
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-md text-sm font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors"
                onClick={onDelete}
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <div className="pt-4 border-t border-gray-100 dark:border-surface-container-high flex items-center justify-between">
            {item.where === "device" ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                <ChipIcon width={12} height={12} aria-hidden={undefined} />
                Made on-device
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                <CloudIcon width={12} height={12} aria-hidden={undefined} />
                Made in the cloud
              </span>
            )}
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Delete"
                aria-label={`Delete ${item.title}`}
                className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-500/10 transition-colors"
                onClick={() => setConfirming(true)}
              >
                <TrashIcon width={15} height={15} />
              </button>
              <button
                type="button"
                className="ml-1 text-sm font-semibold text-brand-primary dark:text-indigo-300 hover:underline underline-offset-4"
                onClick={onOpen}
              >
                {t.action}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
