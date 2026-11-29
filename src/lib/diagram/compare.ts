/*
 * A "compare" diagram needs the names of the two things it compares ("SSD|HDD"). Models sometimes put a
 * heading there instead ("Storage Choice") or write each thing's name as an item label, which drew as
 * "B" and "SSD (undefined)". This recovers the names, or says the diagram can't be drawn (null).
 */
import type { DiagramItem } from "../../types";

type Compared = { a: string; b: string; items: DiagramItem[] };

function compareNames(center: string | undefined, title: string, items: DiagramItem[]): Compared | null {
  const two = (s: string | undefined) => {
    if (!s) return null;
    const m = s.split("|").map((x) => x.trim());
    if (m.length === 2 && m[0] && m[1]) return m as [string, string];
    const vs = s.match(/^(.+?)\s+(?:vs\.?|versus)\s+(.+)$/i);
    return vs ? ([vs[1].trim(), vs[2].trim()] as [string, string]) : null;
  };
  const side = (k: "a" | "b") => items.filter((i) => i.side === k);
  const names = two(center) || two(title);
  if (names) return { a: names[0], b: names[1], items };
  // Every item on a side carries the same label: that label is the name, and its details are the points
  const one = (k: "a" | "b") => {
    const its = side(k);
    const labels = new Set(its.map((i) => i.label.toLowerCase()));
    return its.length && labels.size === 1 && its.every((i) => i.detail) ? its[0].label : "";
  };
  const a = one("a");
  const b = one("b");
  if (!a || !b) return null;
  return { a, b, items: items.map((i) => ({ label: i.detail as string, side: i.side })) };
}

/** A compare diagram with its two names in `center` ("SSD|HDD"), or null when they can't be recovered; other types pass through */
export function fixCompare<D extends { type: string; title: string; center?: string; items: DiagramItem[] }>(d: D): D | null {
  if (d.type !== "compare") return d;
  const c = compareNames(d.center, d.title, d.items);
  return c ? { ...d, center: `${c.a}|${c.b}`, items: c.items } : null;
}
