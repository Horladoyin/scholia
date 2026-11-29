"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AiStatus, DeviceModelState } from "@/types";
import { useSettings } from "@/hooks/use-settings";
import { deviceModelAvailability, downloadDeviceModel } from "@/lib/on-device-ai";

/**
 * Live AI status: Chrome's built-in model, and whether the cloud can be reached right now
 * (`online`: the sidebar's "Internet" row, and it decides Cloud vs Paused and greys out the Cloud pick).
 * Firebase AI Logic falls back to the cloud on its own; this is what tells the user why.
 * The sidebar AI status section, the composer pill, the study chat and /settings all read it.
 */

const KNOWN: DeviceModelState[] = ["available", "downloading", "downloadable", "unavailable", "unsupported"];

const AiStatusContext = createContext<AiStatus | null>(null);

export function AiStatusProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const [device, setDevice] = useState<DeviceModelState>("checking");
  const [online, setOnline] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const alive = useRef(true);

  // Only the latest check keeps polling
  const run = useRef(0);
  /** A progress listener is attached to the running download */
  const following = useRef(false);
  /** Chrome refused to let this page follow a running download without a click */
  const followRefused = useRef(false);
  /** The latest check(), for follow() to call when the download ends */
  const recheck = useRef<() => void>(() => {});

  // A download that's already running (started here, in another tab or by Chrome): ask Chrome to report its progress.
  // create() joins the running download; if Chrome wants a click for it first, the 8-second check carries on instead.
  const follow = useCallback(() => {
    if (following.current || followRefused.current) return;
    following.current = true;
    downloadDeviceModel((p) => alive.current && setProgress(p))
      .then(() => {
        following.current = false;
        if (!alive.current) return;
        setProgress(null);
        recheck.current();
      })
      .catch(() => {
        // Chrome wouldn't let this page join the download (it wants a click first): don't ask again on every check
        following.current = false;
        followRefused.current = true;
        if (alive.current) setProgress(null);
      });
  }, []);
  const check = useCallback(async () => {
    const id = ++run.current;
    clearTimeout(timer.current);
    for (;;) {
      const raw = await deviceModelAvailability();
      if (!alive.current || id !== run.current) return;
      const state = KNOWN.includes(raw as DeviceModelState) ? (raw as DeviceModelState) : "unavailable";
      setDevice(state);
      if (state !== "downloading") return;
      follow();
      // A download (ours or one Chrome started) is running: look again shortly
      await new Promise((r) => (timer.current = setTimeout(r, 8000)));
    }
  }, [follow]);

  useEffect(() => {
    recheck.current = check;
  }, [check]);

  useEffect(() => {
    alive.current = true;
    check();
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    // navigator.onLine is only known in the browser
    setOnline(navigator.onLine);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [check]);

  const download = useCallback(() => {
    if (progress !== null || following.current) return;
    following.current = true;
    followRefused.current = false;
    setDownloadError("");
    setProgress(0);
    setDevice("downloading");
    downloadDeviceModel((p) => alive.current && setProgress(p))
      .catch((e: unknown) => {
        if (alive.current) setDownloadError(e instanceof Error ? e.message : "The download didn’t start.");
      })
      .finally(() => {
        following.current = false;
        if (!alive.current) return;
        setProgress(null);
        check();
      });
  }, [progress, check]);

  const deviceOnly = !!settings.deviceOnly;
  const value = useMemo<AiStatus>(() => {
    const ready = device === "available";
    let cloud: AiStatus["cloud"];
    if (deviceOnly) cloud = ["Off", "st-off"];
    else if (!online) cloud = ["Unreachable", "st-bad"];
    else if (ready) cloud = ["Standby", "st-off"];
    else cloud = ["In use", "st-info"];
    const using = ready ? "device" : !deviceOnly && online ? "cloud" : "none";
    return { device, online, deviceOnly, cloud, using, progress, downloadError, download, recheck: check };
  }, [device, online, deviceOnly, progress, downloadError, download, check]);

  return <AiStatusContext.Provider value={value}>{children}</AiStatusContext.Provider>;
}

export function useAiStatus(): AiStatus {
  const ctx = useContext(AiStatusContext);
  if (!ctx) throw new Error("useAiStatus must be used inside <AiStatusProvider>");
  return ctx;
}
