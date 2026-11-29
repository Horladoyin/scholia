import { getAuth, onAuthStateChanged, signInAnonymously, type Auth, type User as FirebaseUser } from "firebase/auth";
import { firebaseApp } from "@/lib/firebase";

/**
 * Firebase Authentication. Everyone gets an account: a guest (anonymous) one the moment Scholia opens,
 * the way FriendlyMeals does, so their library has an owner in Firestore. Signing in with Google turns the guest account
 * into a Google account (same uid, so the library stays); signing out goes back to a new guest.
 */

let auth: Auth | null = null;

/** The Auth instance, or null on the server or without a Firebase config */
export function firebaseAuth(): Auth | null {
  if (auth) return auth;
  const app = firebaseApp();
  if (!app) return null;
  auth = getAuth(app);
  // No one signed in (first visit, or just signed out): continue as a guest
  onAuthStateChanged(auth, (u) => {
    if (!u && auth) signInAnonymously(auth).catch((e) => console.warn("[Scholia] guest sign-in failed (is Anonymous sign-in enabled?)", e));
  });
  return auth;
}

/** Every account change, starting with the current one (null until Firebase has restored the session) */
export function watchAccount(cb: (u: FirebaseUser | null) => void): () => void {
  const a = firebaseAuth();
  if (!a) return () => {};
  return onAuthStateChanged(a, cb);
}
