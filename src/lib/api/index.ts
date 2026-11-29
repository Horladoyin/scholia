import type { AuthSession, User } from "@/types";
import { httpApi } from "./http";
import { mockApi } from "./mock";
import { firebaseApi } from "./firebase";
import { firebaseConfigured } from "@/lib/firebase";

export { ApiError, formatError } from "./errors";

/**
 * Everything the app asks a server for goes through this one interface.
 *
 * - No NEXT_PUBLIC_API_URL: the in-browser mock answers (works on any static host, including GitHub Pages).
 * - NEXT_PUBLIC_API_URL=https://api.example.com: calls a real backend (an edge function on Vercel,
 *   Cloudflare Workers, Firebase Functions...) at the same /api/auth/* paths.
 * - Otherwise, with the Firebase config set: Firebase Authentication (a guest account, then Google sign-in).
 */
export interface Api {
  /** Sign in with Google. Resolves with the session, or null when the person closed Google's window. */
  google(): Promise<AuthSession | null>;
  me(token: string): Promise<User>;
  logout(token: string | null): Promise<void>;
  /** Providers that know the signed-in account themselves (Firebase) report every change here instead of a token */
  watch?(cb: (user: User | null) => void): () => void;
}

const base = process.env.NEXT_PUBLIC_API_URL;

export const api: Api = base ? httpApi(base) : firebaseConfigured ? firebaseApi : mockApi;
