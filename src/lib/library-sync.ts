import { collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, setDoc, type Unsubscribe } from "firebase/firestore";
import type { User as FirebaseUser } from "firebase/auth";
import { watchAccount } from "@/lib/auth";
import { firestore } from "@/lib/firestore";
import { deletedIds, forgetLocalLibrary, loadLibrary, replaceLocalLibrary, setLibraryCloud, type SavedStudy } from "@/lib/library";
import { readJson, writeJson } from "@/lib/storage";

/**
 * Keeps the library in Firestore at users/{uid}/library/{id}, one document per study guide, quiz or deck.
 * Only its owner can read or write it (firestore.rules). The browser's copy and the cloud's are merged by
 * `updatedAt`, so what you made offline or as a guest is uploaded, and what you made on another device appears.
 * - Guest → signs up: same account (linked), nothing moves.
 * - Guest → logs in to an existing account: the guest's items are added to that account.
 * - Signs out: this browser's copy is cleared (it's safe in the account); the new guest starts empty.
 */

const OWNER = "scholia.library.owner";
const CLEARED = "scholia.library.clearedAt";
const MAX_ITEMS = 200;
/** Firestore documents are limited to 1 MiB; a bigger item stays in this browser only */
const MAX_DATA = 900_000;

interface CloudDoc {
  type: SavedStudy["type"];
  title: string;
  meta: string;
  progress: number | null;
  where: SavedStudy["where"];
  savedAt: string;
  updatedAt: string;
  /** The saved request as JSON (it holds nested arrays, which Firestore fields can't) */
  data: string;
}

const stamp = (x: SavedStudy) => x.updatedAt || x.savedAt;

function toDoc(x: SavedStudy): CloudDoc | null {
  const data = JSON.stringify(x.request);
  if (data.length > MAX_DATA) return null;
  return { type: x.type, title: x.title, meta: x.meta, progress: x.progress, where: x.where, savedAt: x.savedAt, updatedAt: stamp(x), data };
}

function fromDoc(id: string, d: CloudDoc): SavedStudy | null {
  try {
    return { id, type: d.type, title: d.title, meta: d.meta, progress: d.progress ?? null, where: d.where, savedAt: d.savedAt, updatedAt: d.updatedAt, request: JSON.parse(d.data) };
  } catch {
    return null;
  }
}

let started = false;
let stopSnapshot: Unsubscribe | null = null;

/** Start syncing for whoever is signed in (guest or account). Safe to call more than once. */
export function startLibrarySync() {
  if (started || typeof window === "undefined" || !firestore()) return;
  started = true;
  watchAccount(onAccount);
}

function onAccount(u: FirebaseUser | null) {
  stopSnapshot?.();
  stopSnapshot = null;
  setLibraryCloud(null);
  const db = firestore();
  if (!u || !db) return;

  // Signed out of an account (or into another one): this browser's copy belonged to it and is safe there
  const owner = readJson<{ uid: string; guest: boolean } | null>(OWNER, null);
  if (owner && owner.uid !== u.uid && !owner.guest) forgetLocalLibrary();
  writeJson(OWNER, { uid: u.uid, guest: u.isAnonymous });

  const col = collection(db, "users", u.uid, "library");
  // Items the rules refused, at the version refused: not sent again until they change. (A refused write is undone
  // in the local cache, which fires the snapshot, which would upload it again, every second or so.)
  const refused = new Map<string, string>();
  const push = (items: SavedStudy[]) => {
    for (const x of items) {
      const d = toDoc(x);
      if (!d || refused.get(x.id) === stamp(x)) continue;
      setDoc(doc(col, x.id), d).catch((e: unknown) => {
        if ((e as { code?: string })?.code === "permission-denied") refused.set(x.id, stamp(x));
        console.warn("[Scholia] library item not saved to the cloud", e);
      });
    }
  };
  const removeDocs = (ids: string[]) => {
    for (const id of ids) deleteDoc(doc(col, id)).catch((e) => console.warn("[Scholia] library item not deleted in the cloud", e));
  };
  setLibraryCloud({
    push,
    remove: removeDocs,
    clear() {
      writeJson(CLEARED, new Date().toISOString());
      getDocs(col)
        .then((snap) => Promise.all(snap.docs.map((d) => deleteDoc(d.ref))))
        .catch((e) => console.warn("[Scholia] library not cleared in the cloud", e));
    },
  });

  // Merge every time the cloud copy changes (another device, or our own writes landing)
  stopSnapshot = onSnapshot(
    query(col, orderBy("savedAt", "desc"), limit(MAX_ITEMS)),
    (snap) => {
      const cleared = readJson<string>(CLEARED, "");
      const deleted = deletedIds();
      const remote = new Map<string, SavedStudy>();
      const stale: string[] = [];
      snap.docs.forEach((d) => {
        // Deleted here, still in the cloud (e.g. deleted while offline): finish deleting it there
        if (deleted.has(d.id)) {
          if (!d.metadata.hasPendingWrites) stale.push(d.id);
          return;
        }
        const x = fromDoc(d.id, d.data() as CloudDoc);
        if (x && !(cleared && stamp(x) <= cleared)) remote.set(d.id, x);
      });
      if (stale.length && !snap.metadata.fromCache) removeDocs(stale);
      const stored = loadLibrary();
      const local = stored.filter((x) => !deleted.has(x.id));
      const merged = new Map(remote);
      const upload: SavedStudy[] = [];
      for (const x of local) {
        const r = remote.get(x.id);
        if (!r || stamp(x) > stamp(r)) {
          merged.set(x.id, x);
          upload.push(x);
        }
      }
      const next = [...merged.values()];
      // (a deleted item that came back into this browser, e.g. from a tab running an older version, is dropped again)
      const same = stored.length === local.length && next.length === local.length && next.every((x) => local.some((l) => l.id === x.id && stamp(l) === stamp(x)));
      if (!same) replaceLocalLibrary(next);
      if (upload.length) push(upload);
    },
    (e) => console.warn("[Scholia] library sync stopped", e),
  );
}
