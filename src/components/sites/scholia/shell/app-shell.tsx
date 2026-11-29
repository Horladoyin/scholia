"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AuthProvider } from "@/hooks/use-auth";
import { AiStatusProvider } from "@/hooks/use-ai-status";
import { SettingsProvider } from "@/hooks/use-settings";
import { ThemeProvider } from "@/hooks/use-theme";
import { VoiceProvider } from "@/hooks/use-voice";
import { pageFromPath } from "@/lib/routes";
import { startRemoteConfig } from "@/lib/remote-config";
import { startLibrarySync } from "@/lib/library-sync";
import { SignInDialog } from "@/components/sites/scholia/auth/sign-in-dialog";
import { ShellContext, type ShellHandlers, type ShellValue } from "./shell-context";
import { Sidebar, TopBar } from "./sidebar";
import { PwaUpdate } from "./pwa-update";

/** The app frame: providers, sidebar, the scrolling page area, and the slot the study chat docks into. */
export function AppShell({ children }: { children: ReactNode }) {
  // Firebase: Remote Config values, and the library synced to Firestore for the signed-in (or guest) account
  useEffect(() => {
    startRemoteConfig();
    startLibrarySync();
  }, []);

  return (
    <SettingsProvider>
      <ThemeProvider>
        <AuthProvider>
          <AiStatusProvider>
            <VoiceProvider>
              <Frame>{children}</Frame>
              <SignInDialog />
              <PwaUpdate />
            </VoiceProvider>
          </AiStatusProvider>
        </AuthProvider>
      </ThemeProvider>
    </SettingsProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const page = pageFromPath(usePathname());
  const mainRef = useRef<HTMLDivElement>(null);
  const handlers = useRef<ShellHandlers>({});
  const [chatSlot, setChatSlot] = useState<HTMLDivElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Page styles are scoped to html[data-page]; the script in app/layout.tsx sets it for the first paint
  useEffect(() => {
    document.documentElement.setAttribute("data-page", page);
    mainRef.current?.scrollTo({ top: 0 });
  }, [page]);

  const value = useMemo<ShellValue>(() => ({ mainRef, chatSlot, drawerOpen, setDrawerOpen, handlers }), [chatSlot, drawerOpen]);
  const home = page === "home";

  return (
    <ShellContext.Provider value={value}>
      <div className="flex h-screen w-full">
        <Sidebar />
        <div id="mainScroll" ref={mainRef} className={`${home ? "no-scrollbar" : "thin-scroll"} flex-1 min-w-0 h-screen overflow-y-auto`}>
          <TopBar />
          {children}
        </div>
        {/* The study chat panel and its rail render here, beside the page (see StudyChat) */}
        <div ref={setChatSlot} className="contents" />
      </div>
    </ShellContext.Provider>
  );
}
