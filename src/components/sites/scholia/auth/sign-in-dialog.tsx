"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/use-auth";
import { GoogleLogo } from "@/components/sites/scholia/icons";

/** Shown when Google sign-in fails: what went wrong, and a way to try again. */

/** Google's own sign-in button: the standard G, "Continue with Google", Roboto Medium, Google's light and dark colours */
export function GoogleButton({ className = "" }: { className?: string }) {
  const { signIn, busy } = useAuth();
  return (
    <button type="button" disabled={busy} aria-busy={busy} onClick={() => void signIn()} className={`gsi-btn ${className}`}>
      <GoogleLogo />
      <span>Continue with Google</span>
    </button>
  );
}

export function SignInDialog() {
  const { dialog, closeDialog } = useAuth();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dialog.open) return;
    boxRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDialog();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog.open, closeDialog]);

  if (!dialog.open) return null;
  return (
    <div
      id="aid-auth-modal"
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDialog();
      }}
    >
      <div className="bg-white dark:bg-surface-container rounded-2xl w-full max-w-sm mx-auto shadow-2xl border border-gray-200 dark:border-surface-container-high p-7" role="alertdialog" aria-modal="true" aria-labelledby="aid-modal-title" aria-describedby="aid-modal-error">
        <h2 id="aid-modal-title" className="text-lg font-bold text-brand-dark dark:text-white">
          Sign-in didn’t finish
        </h2>
        <p id="aid-modal-error" className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
          {dialog.error}
        </p>
        <div ref={boxRef} className="mt-6 flex flex-col gap-2">
          <GoogleButton className="w-full" />
          <button type="button" className="h-10 rounded-lg text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-brand-dark dark:hover:text-white transition-colors" onClick={closeDialog}>
            Keep using Scholia as a guest
          </button>
        </div>
      </div>
    </div>
  );
}
