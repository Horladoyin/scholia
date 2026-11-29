// Writes out/sw.js, the service worker that lets Scholia open and run with no connection.
// Runs after `next build` (see package.json "build"), over the finished static export.
//
// - Precaches the whole app: every page's index.html, the router's .txt files (so moving between pages works
//   offline), JS, CSS and fonts. That includes the diagram libraries (Mermaid, JSXGraph, smiles-drawer), so
//   lessons draw their diagrams offline too. A new build changes the precache list, so the browser fetches only
//   the files that changed and the app offers "Reload" when the update is ready (shell/pwa-update.tsx).
// - Google Fonts (JetBrains Mono, Material Symbols) are cached as they're first used.
// - Everything else, all of Firebase included (Auth, Firestore, Remote Config, AI Logic, App Check), is cross-origin
//   or under /__/ and goes straight to the network: Firestore keeps its own offline copy, and the AI falls back to
//   the on-device model.
import path from "node:path";
import { generateSW } from "workbox-build";

const OUT = path.resolve(process.argv[2] || "out");
const YEAR = 60 * 60 * 24 * 365;

const { count, size, warnings } = await generateSW({
  globDirectory: OUT,
  globPatterns: ["**/*.{html,txt,js,mjs,css,woff2,png,svg,webmanifest}"],
  // On Windows builds flatten-export-segments.mjs copies the nested prefetch files to their flat names; only the flat ones are asked for
  globIgnores: ["sw.js", "**/__next.*/**"],
  swDest: path.join(OUT, "sw.js"),
  // The biggest chunks (Mermaid) are over Workbox's 2 MB default
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
  // Hashed file names already change with their contents
  dontCacheBustURLsMatching: /^_next\/static\//,
  // /quiz/ is served from quiz/index.html; the router asks for index.txt?_rsc=…, and pages may carry ?query
  directoryIndex: "index.html",
  ignoreURLParametersMatching: [/.*/],
  cleanupOutdatedCaches: true,
  clientsClaim: true,
  // Wait for the page to say "reload" (SKIP_WAITING message), so an open lesson is never swapped out under the learner
  skipWaiting: false,
  inlineWorkboxRuntime: true,
  sourcemap: false,
  runtimeCaching: [
    {
      urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com",
      handler: "StaleWhileRevalidate",
      options: { cacheName: "google-fonts-css" },
    },
    {
      urlPattern: ({ url }) => url.origin === "https://fonts.gstatic.com",
      handler: "CacheFirst",
      options: {
        cacheName: "google-fonts",
        cacheableResponse: { statuses: [0, 200] },
        expiration: { maxEntries: 30, maxAgeSeconds: YEAR },
      },
    },
  ],
});

for (const w of warnings) console.warn("[sw]", w);
console.log(`[sw] out/sw.js precaches ${count} files, ${(size / 1024 / 1024).toFixed(1)} MB`);
