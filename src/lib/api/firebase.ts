import { GoogleAuthProvider, linkWithPopup, signInWithCredential, signInWithPopup, signOut, type User as FirebaseUser } from "firebase/auth";
import { FirebaseError } from "firebase/app";
import type { AuthSession, User } from "@/types";
import { firebaseAuth, watchAccount } from "@/lib/auth";
import { ApiError } from "./errors";
import type { Api } from "./index";

/**
 * Sign-in through Firebase Authentication: Google, on top of the guest account everyone starts with.
 * Signing in links Google to the guest account, so what was made as a guest stays in the library.
 */

function toUser(u: FirebaseUser): User {
  // A linked guest account may only carry the Google profile in providerData
  const g = u.providerData.find((p) => p.providerId === GoogleAuthProvider.PROVIDER_ID);
  const email = u.email || g?.email || "";
  const name = u.displayName || g?.displayName || (email || "student").split("@")[0];
  const photo = u.photoURL || g?.photoURL || "";
  return { id: u.uid, email, name, ...(photo ? { avatar_url: photo } : {}) };
}

async function session(u: FirebaseUser): Promise<AuthSession> {
  return { token: await u.getIdToken(), user: toUser(u) };
}

function auth() {
  const a = firebaseAuth();
  if (!a) throw new ApiError("Sign-in isn’t set up yet (Firebase config is missing).", 503);
  return a;
}

/** Firebase's error codes as messages the dialog can show */
function friendly(e: unknown): never {
  if (e instanceof ApiError) throw e;
  const code = e instanceof FirebaseError ? e.code : "";
  const msg: Record<string, [string, number]> = {
    "auth/popup-blocked": ["Your browser blocked the Google window. Allow pop-ups for this site, then try again.", 400],
    "auth/unauthorized-domain": ["Google sign-in isn’t allowed on this address yet.", 403],
    "auth/operation-not-allowed": ["Google sign-in isn’t turned on for this project yet.", 503],
    "auth/too-many-requests": ["Too many attempts. Wait a minute and try again.", 429],
    "auth/network-request-failed": ["Couldn’t reach Google. Check your connection.", 503],
    "auth/user-disabled": ["This account has been turned off.", 403],
  };
  if (!msg[code]) console.warn("[Scholia] Google sign-in failed", code || e);
  const [m, status] = msg[code] || [`Google sign-in didn’t finish${code ? ` (${code.replace("auth/", "")})` : ""}. Please try again.`, 400];
  throw new ApiError(m, status);
}

const CANCELLED = ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"];

export const firebaseApi: Api = {
  async google() {
    const a = auth();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const guest = a.currentUser?.isAnonymous ? a.currentUser : null;
    try {
      // Keep the guest's uid (and so their library) by linking Google to it
      const cred = guest ? await linkWithPopup(guest, provider) : await signInWithPopup(a, provider);
      return await session(cred.user);
    } catch (e) {
      const code = e instanceof FirebaseError ? e.code : "";
      if (CANCELLED.includes(code)) return null;
      // This Google account (or its email) already has a Scholia account, made on another device or before
      // Google sign-in: sign in to that one instead of attaching Google to this guest
      if ((code === "auth/credential-already-in-use" || code === "auth/email-already-in-use") && e instanceof FirebaseError) {
        const again = GoogleAuthProvider.credentialFromError(e);
        if (again) {
          try {
            return await session((await signInWithCredential(a, again)).user);
          } catch (e2) {
            friendly(e2);
          }
        }
      }
      friendly(e);
    }
  },
  async me() {
    const a = auth();
    await a.authStateReady();
    const u = a.currentUser;
    if (!u || u.isAnonymous) throw new ApiError("Not signed in.", 401);
    return toUser(u);
  },
  async logout() {
    // The guest sign-in in lib/auth starts a fresh guest account
    await signOut(auth());
  },
  watch(cb) {
    return watchAccount((u) => cb(u && !u.isAnonymous ? toUser(u) : null));
  },
};
