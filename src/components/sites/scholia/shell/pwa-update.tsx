"use client";

import { useEffect, useRef, useState } from "react";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";

/**
 * Registers the service worker (out/sw.js, from scripts/build-sw.mjs) in production builds, and when a new version
 * of the app has downloaded, offers to reload into it. The new version never takes over on its own, so a lesson
 * being read is never swapped out mid-way.
 */
export function PwaUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const accepted = useRef(false);

  useEffect(() => {
    // next dev serves no sw.js, and a worker caching dev files would get in the way
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    let reg: ServiceWorkerRegistration | undefined;

    // A worker that installs while this page is already controlled is an update (the first install isn't)
    const watch = (worker: ServiceWorker | null) => {
      if (!worker) return;
      const check = () => {
        if (worker.state === "installed" && sw.controller) setWaiting(worker);
      };
      check();
      worker.addEventListener("statechange", check);
    };
    const onUpdateFound = () => watch(reg?.installing ?? null);
    // Look for a new version when the learner comes back to the tab (an installed app can stay open for days)
    const onVisible = () => {
      if (document.visibilityState === "visible") reg?.update().catch(() => {});
    };
    // The new worker took over after "Reload": load the page from it
    const onControllerChange = () => {
      if (accepted.current) location.reload();
    };

    sw.register(`${base}/sw.js`, { scope: `${base}/` })
      .then((r) => {
        reg = r;
        watch(r.waiting);
        r.addEventListener("updatefound", onUpdateFound);
      })
      .catch((e: unknown) => console.warn("[Scholia] service worker not registered", e));
    sw.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      reg?.removeEventListener("updatefound", onUpdateFound);
      sw.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!waiting) return null;

  const reload = () => {
    accepted.current = true;
    waiting.postMessage({ type: "SKIP_WAITING" });
  };

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-card-foreground shadow-lg sm:inset-x-auto sm:right-4"
    >
      <span className="flex-1">A new version of Scholia is ready.</span>
      <button type="button" onClick={() => setWaiting(null)} className="rounded-lg px-3 py-1.5 font-medium text-muted-foreground hover:text-card-foreground">
        Later
      </button>
      <button type="button" onClick={reload} className="rounded-lg bg-primary px-3 py-1.5 font-medium text-primary-foreground hover:opacity-90">
        Reload
      </button>
    </div>
  );
}
