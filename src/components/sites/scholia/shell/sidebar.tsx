"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ToolMode } from "@/types";
import { LIBRARY_TYPES, TOOL_ORDER, useLibrary, type SavedStudy } from "@/lib/library";
import { homeWithMode, itemPath, pageFromPath, TOOL_PAGES } from "@/lib/routes";
import { readString, writeString } from "@/lib/storage";
import { GraduationCapIcon, LibraryIcon, PanelLeftIcon, PlusIcon, SearchIcon, TOOL_ICONS } from "@/components/sites/scholia/icons";
import { AiStatusRail, AiStatusSection } from "./ai-status-card";
import { AccountMenu } from "./account-menu";
import { useShell } from "./shell-context";

const COLLAPSED_KEY = "sidebarCollapsed";
const isMobile = () => window.matchMedia("(max-width: 767px)").matches;


export function Sidebar() {
  const { drawerOpen, setDrawerOpen, handlers, mainRef } = useShell();
  const router = useRouter();
  const page = pageFromPath(usePathname());
  // The latest things Scholia made for you (newest first)
  const recent = useLibrary().slice(0, 5);
  const openRecent = (i: SavedStudy) => {
    close();
    router.push(itemPath(i.type, i.id));
  };
  // null until the saved state is read (the <html> class set before paint covers that moment)
  const [collapsed, setCollapsed] = useState<boolean | null>(null);

  // Restore the saved state (the script in app/layout.tsx already applied it to <html> before paint)
  useEffect(() => {
    // localStorage is only readable in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(readString(COLLAPSED_KEY) === "1");
  }, []);
  useEffect(() => {
    if (collapsed !== null) document.documentElement.classList.toggle("sb-collapsed", collapsed);
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setDrawerOpen]);

  const close = () => setDrawerOpen(false);

  function toggleCollapse() {
    if (isMobile()) return close();
    const next = !collapsed;
    setCollapsed(next);
    writeString(COLLAPSED_KEY, next ? "1" : "0");
  }

  function newSession() {
    close();
    if (handlers.current.onNewSession) handlers.current.onNewSession();
    else router.push("/");
  }

  function openTool(mode: ToolMode) {
    close();
    if (handlers.current.onStudyMode) {
      mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      handlers.current.onStudyMode(mode);
    } else {
      router.push(homeWithMode(mode));
    }
  }

  const libraryActive = page === "library";
  const toolActive = (m: ToolMode) => (TOOL_PAGES as string[]).includes(page) && page === m;

  return (
    <>
      <aside
        id="sidebar"
        className={`flex flex-col h-screen shrink-0 px-3 pt-3 pb-3 z-40${collapsed ? " collapsed" : ""}${drawerOpen ? " open" : ""}`}
        aria-label="Sidebar"
      >
        {/* Logo + collapse */}
        <div id="sbHeader" className="flex items-center justify-between mb-4 px-1">
          <Link href="/" className="flex items-center gap-2.5 hover:opacity-90 transition-opacity" title="Scholia home" onClick={close}>
            <div className="bg-brand-primary text-white rounded-lg flex items-center justify-center h-9 w-9 shrink-0">
              <GraduationCapIcon width={18} height={18} aria-hidden={undefined} />
            </div>
            <span className="sb-label font-bold text-lg text-brand-dark dark:text-white">Scholia</span>
          </Link>
          <button id="sbCollapse" className="sb-icon-btn" aria-label="Collapse sidebar" title="Collapse sidebar" onClick={toggleCollapse}>
            <PanelLeftIcon width={18} height={18} aria-hidden={undefined} />
          </button>
        </div>

        {/* Primary action */}
        <button id="sbNewCourse" className="sb-new mb-3" title="New session" onClick={newSession}>
          <PlusIcon strokeWidth={2.2} aria-hidden={undefined} />
          <span className="sb-label">New session</span>
        </button>

        {/* Navigation */}
        <nav className="flex flex-col gap-0.5" aria-label="Main">
          <Link href="/library/#search" className="sb-item" title="Search" onClick={close}>
            <SearchIcon aria-hidden={undefined} />
            <span className="sb-label">Search</span>
          </Link>
          <Link
            href="/library/"
            className={`sb-item${libraryActive ? " active" : ""}`}
            aria-current={libraryActive ? "page" : undefined}
            title="Library"
            onClick={close}
          >
            <LibraryIcon aria-hidden={undefined} />
            <span className="sb-label">Library</span>
          </Link>
        </nav>

        {/* Scrollable lists */}
        <div className="sb-scroll flex-1 min-h-0 overflow-y-auto -ml-1 pl-1 -mr-3 pr-2 mt-1">
          <div className="sb-section">
            <div className="sb-heading">Study tools</div>
            {TOOL_ORDER.map((mode) => {
              const Icon = TOOL_ICONS[mode];
              const on = toolActive(mode);
              return (
                <button
                  key={mode}
                  type="button"
                  className={`sb-item w-full${on ? " active" : ""}`}
                  data-mode={mode}
                  aria-current={on ? "page" : undefined}
                  title={LIBRARY_TYPES[mode].label}
                  onClick={() => openTool(mode)}
                >
                  <Icon aria-hidden={undefined} />
                  <span className="sb-label">{LIBRARY_TYPES[mode].label}</span>
                </button>
              );
            })}
          </div>
          {recent.length > 0 && (
            <div className="sb-section">
              <div className="sb-heading">Recent</div>
              <div id="sbRecent" className="flex flex-col gap-0.5">
                {recent.map((i) => {
                  const Icon = TOOL_ICONS[i.type];
                  return (
                    <Link
                      key={i.id}
                      className="sb-recent"
                      href={itemPath(i.type, i.id)}
                      title={`${LIBRARY_TYPES[i.type].label}: ${i.title}`}
                      onClick={(e) => {
                        e.preventDefault();
                        openRecent(i);
                      }}
                    >
                      <Icon className="sb-recent-icon" />
                      <span className="sb-recent-title">{i.title}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* AI status, pinned above the account row: a section when open, dots on the collapsed rail */}
        <div id="sbStatus" className="pt-1">
          <AiStatusSection onNavigate={close} />
          <div className="st-rail">
            <AiStatusRail onNavigate={close} />
          </div>
        </div>

        {/* Account row + menu */}
        <div id="sbFooter" className="relative pt-2 mt-2 border-t border-gray-200 dark:border-surface-container-high">
          <AccountMenu onAction={close} />
        </div>
      </aside>
      <div id="sbBackdrop" className={`${drawerOpen ? "" : "hidden "}fixed inset-0 bg-black/40 z-[65] md:hidden`} onClick={close} />
    </>
  );
}

export function TopBar() {
  const { setDrawerOpen, handlers } = useShell();
  const router = useRouter();
  return (
    <div className="md:hidden sticky top-0 z-30 flex items-center justify-between h-14 px-3 bg-white/85 dark:bg-background/85 backdrop-blur-sm border-b border-gray-100 dark:border-surface-container-high">
      <button id="sbOpen" className="sb-icon-btn" aria-label="Open sidebar" onClick={() => setDrawerOpen(true)}>
        <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      <span className="font-bold text-brand-dark dark:text-white">Scholia</span>
      <button
        className="sb-icon-btn js-new-course"
        aria-label="New session"
        onClick={() => {
          if (handlers.current.onNewSession) handlers.current.onNewSession();
          else router.push("/");
        }}
      >
        <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>
    </div>
  );
}
