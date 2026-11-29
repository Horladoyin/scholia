"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AuthSession, User } from "@/types";
import { api, ApiError, formatError } from "@/lib/api";
import { readJson, readString, remove, writeJson, writeString } from "@/lib/storage";

/** Sign-in state (Google), the session token, and the dialog shown when Google sign-in fails. */

const TOKEN_KEY = "scholia_token";
const USER_KEY = "scholia_user";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_failed: "Social sign-in failed. Please try again.",
  no_email: "We couldn't get an email address from that account.",
};

interface AuthValue {
  user: User | null;
  /** A token exists but the user isn't loaded yet */
  pending: boolean;
  /** The Google window is open */
  busy: boolean;
  /** Shown when sign-in fails, with a way to try again */
  dialog: { open: boolean; error: string | null };
  /** Open Google's sign-in window */
  signIn: () => Promise<void>;
  closeDialog: () => void;
  logout: () => Promise<void>;
  getToken: () => string | null;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<AuthValue["dialog"]>({ open: false, error: null });
  const started = useRef(false);

  const fail = useCallback((error: string) => setDialog({ open: true, error }), []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    // Social login returns the token (or an error) in the URL fragment
    let oauthError: string | null = null;
    const hash = location.hash.slice(1);
    if (hash.includes("scholia_token=") || hash.includes("auth_error=")) {
      const p = new URLSearchParams(hash);
      history.replaceState(null, "", location.pathname + location.search);
      const t = p.get("scholia_token");
      if (t) {
        writeString(TOKEN_KEY, t);
        remove(USER_KEY);
      }
      oauthError = p.get("auth_error");
    }

    // Firebase Auth keeps the session itself (see the effect below)
    const token = api.watch ? null : readString(TOKEN_KEY);
    if (api.watch) {
      // nothing to restore here
    } else if (!token) {
      remove(USER_KEY);
    } else {
      // Show the cached user at once (no login-button flash), then confirm with the server
      const cached = readJson<User | null>(USER_KEY, null);
      // The token is only readable in the browser
      if (cached) setUser(cached);
      else setPending(true);
      api.me(token).then(
        (u) => {
          setUser(u);
          writeJson(USER_KEY, u);
          setPending(false);
        },
        (e: unknown) => {
          // Only drop the session on an explicit auth failure; keep the cached user on network errors
          if (e instanceof ApiError && e.status === 401) {
            remove(TOKEN_KEY);
            remove(USER_KEY);
            setUser(null);
          }
          setPending(false);
        },
      );
    }
    if (oauthError) fail(OAUTH_ERROR_MESSAGES[oauthError] || "Sign-in failed. Please try again.");
  }, [fail]);

  // Firebase Auth: follow the signed-in account (guests count as signed out). The last account is shown
  // at once from this browser so the account button doesn't flash, then confirmed by Firebase.
  useEffect(() => {
    if (!api.watch) return;
    const cached = readJson<User | null>(USER_KEY, null);
    // The cached account is only readable in the browser
    if (cached) setUser(cached);
    return api.watch((u) => {
      setUser(u);
      setPending(false);
      if (u) writeJson(USER_KEY, u);
      else remove(USER_KEY);
    });
  }, []);

  const signedIn = useCallback((s: AuthSession) => {
    writeString(TOKEN_KEY, s.token);
    writeJson(USER_KEY, s.user);
    setUser(s.user);
    setPending(false);
    setDialog({ open: false, error: null });
  }, []);

  const busyRef = useRef(false);
  const signIn = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const s = await api.google();
      if (s) signedIn(s);
    } catch (e) {
      fail(formatError(e) || "Google sign-in didn’t finish. Please try again.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [signedIn, fail]);

  const logout = useCallback(async () => {
    try {
      await api.logout(readString(TOKEN_KEY));
    } catch {
      /* signed out locally either way */
    }
    remove(TOKEN_KEY);
    remove(USER_KEY);
    setUser(null);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      pending,
      busy,
      dialog,
      signIn,
      closeDialog: () => setDialog({ open: false, error: null }),
      logout,
      getToken: () => (api.watch ? null : readString(TOKEN_KEY)),
    }),
    [user, pending, busy, dialog, signIn, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
