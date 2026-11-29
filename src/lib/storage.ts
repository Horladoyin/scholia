/** localStorage / sessionStorage helpers that never throw (private mode, blocked storage). */

type Area = "local" | "session";

function area(which: Area): Storage | null {
  try {
    return which === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readString(key: string, which: Area = "local"): string | null {
  try {
    return area(which)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeString(key: string, value: string, which: Area = "local"): void {
  try {
    area(which)?.setItem(key, value);
  } catch {
    /* storage blocked */
  }
}

export function remove(key: string, which: Area = "local"): void {
  try {
    area(which)?.removeItem(key);
  } catch {
    /* storage blocked */
  }
}

export function readJson<T>(key: string, fallback: T, which: Area = "local"): T {
  const raw = readString(key, which);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown, which: Area = "local"): void {
  writeString(key, JSON.stringify(value), which);
}

/** Every key in an area (for scanning, e.g. chat logs) */
export function keys(which: Area = "local"): string[] {
  const s = area(which);
  if (!s) return [];
  const out: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k) out.push(k);
    }
  } catch {
    /* storage blocked */
  }
  return out;
}
