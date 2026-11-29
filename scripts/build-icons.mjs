// Makes the PWA icons in public/icons/ from the same mark as public/favicon.svg.
// Run once when the logo changes: node scripts/build-icons.mjs (the PNGs are kept in public/, not built each time).
//  - icon-*.png: the favicon as it is (rounded indigo tile)
//  - maskable-512.png: a full-bleed indigo square with the cap inside the 80% safe zone, so Android can crop it to any shape
//  - apple-touch-icon.png: a full-bleed square (iOS rounds the corners itself)
import { promises as fs } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT = path.resolve("public/icons");
const INDIGO = "#4F46E5";
const CAP = `<g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5">
  <path d="M17.42 8.922a2 2 0 0 0-.019-3.838L10.83 2.34a2 2 0 0 0-1.66 0L.6 5.08a2 2 0 0 0 0 3.832l8.57 2.744a2 2 0 0 0 1.66 0z"/>
  <path d="M18 8v6"/>
  <path d="M4 10.5V14a6 3 0 0 0 12 0v-3.5"/>
</g>`;

// The cap is drawn in a 20x20 box; `scale` is how much of the 32-unit tile it fills
const tile = ({ rounded, scale }) => {
  const s = (32 * scale) / 20;
  const o = (32 - 20 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" ${rounded ? 'rx="6"' : ""} fill="${INDIGO}"/>
  <g transform="translate(${o} ${o}) scale(${s})">${CAP}</g>
</svg>`;
};

const icons = [
  { file: "icon-192.png", size: 192, svg: tile({ rounded: true, scale: 0.625 }) },
  { file: "icon-512.png", size: 512, svg: tile({ rounded: true, scale: 0.625 }) },
  { file: "maskable-512.png", size: 512, svg: tile({ rounded: false, scale: 0.5 }) },
  { file: "apple-touch-icon.png", size: 180, svg: tile({ rounded: false, scale: 0.56 }) },
];

await fs.mkdir(OUT, { recursive: true });
for (const { file, size, svg } of icons) {
  await sharp(Buffer.from(svg), { density: (72 * size) / 32 }).resize(size, size).png().toFile(path.join(OUT, file));
  console.log("wrote", path.join("public/icons", file));
}
