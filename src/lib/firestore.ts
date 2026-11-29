import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore } from "firebase/firestore";
import { firebaseApp } from "@/lib/firebase";

/**
 * Cloud Firestore, with its offline cache on: reads come from the cache and writes made offline are sent
 * when the connection comes back, which fits the hybrid app (the library works without a connection).
 */

let db: Firestore | null = null;

// With Scholia open in several tabs, only one tab runs the shared cache's upkeep; the SDK logs the others'
// attempts ("Failed to obtain primary lease for action …") as errors although nothing is wrong. Keep those quiet.
function quietLeaseNotices() {
  const error = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (args.some((a) => typeof a === "string" && a.includes("Failed to obtain primary lease"))) return;
    error(...args);
  };
}

export function firestore(): Firestore | null {
  if (db) return db;
  const app = firebaseApp();
  if (!app) return null;
  quietLeaseNotices();
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ignoreUndefinedProperties: true });
  } catch {
    // Already initialised (e.g. after a hot reload)
    db = getFirestore(app);
  }
  return db;
}
