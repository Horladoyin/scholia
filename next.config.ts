import type { NextConfig } from "next";

/**
 * Scholia ships as a static site: `npm run build` exports every page to out/ as plain files.
 * - Each route gets its own folder (out/quiz/index.html), so hosts serve it without rewrites.
 * - NEXT_PUBLIC_BASE_PATH is set when the site lives under a sub-path (a GitHub Pages project site).
 */
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? "",
  // No image server on a static host
  images: { unoptimized: true },
  devIndicators: false,
};

export default config;
