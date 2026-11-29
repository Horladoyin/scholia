import { defineConfig, globalIgnores } from "eslint/config";
import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

// Next's recommended rules for React, Core Web Vitals and TypeScript.
// Lint only the app: skip build output and the coding-agent skill folders.
export default defineConfig([
  ...coreWebVitals,
  ...typescript,
  globalIgnores([".next/**", "out/**", "next-env.d.ts", ".agents/**", ".claude/**"]),
]);
