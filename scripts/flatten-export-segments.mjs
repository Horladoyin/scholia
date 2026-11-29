// Next 16 static export on Windows writes the router's prefetch files into nested folders
// (out/library/__next.library/__PAGE__.txt) because the segment path keeps Windows backslashes.
// The browser asks for the flat name (out/library/__next.library.__PAGE__.txt), so every prefetch 404s.
// This copies each nested file to its flat name. On Linux/macOS builds there is nothing to do.
import { promises as fs } from "node:fs";
import path from "node:path";

const OUT = path.resolve(process.argv[2] || "out");

async function walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("__next.")) await flatten(full, dir, entry.name);
    else if (entry.name !== "_next") await walk(full);
  }
}

// Turns <parent>/__next.a/b/c.txt into <parent>/__next.a.b.c.txt
async function flatten(dir, parent, prefix) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const name = `${prefix}.${entry.name}`;
    if (entry.isDirectory()) await flatten(full, parent, name);
    else await fs.copyFile(full, path.join(parent, name));
  }
}

await walk(OUT);
