<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Scholia

## What This Is
A study app (Learn, Summary, Quiz, Flashcards, Library, Settings, Help, and a privacy policy at /privacy/ that Google's sign-in screen links to; it uses Help's page styles) that runs AI on the device where it can and falls back to the cloud. It is a static Next.js site. See README.md for running and deploying.

## Tech Stack
- **Framework:** Next.js 16 (App Router, React 19, TypeScript strict), static export (`output: "export"`, `trailingSlash`)
- **Type:** Inter for titles and text (`font-sans`; `font-serif` is Inter too), loaded once in `app/layout.tsx` with next/font; JetBrains Mono for code
- **Look:** Home sets it: calm, centred, solid indigo as the one accent, faint study doodles. Other pages carry the doodles via `shell/page-motif.tsx` (`<PageMotif centered />` for centred headers). No tinted badge pills, no black filled buttons.
- **UI:** Tailwind CSS v4, with fixed hex colour tokens in `src/app/globals.css`
- **Icons:** inline SVG components in `src/components/sites/scholia/icons.tsx` (+ Material Symbols font)
- **PWA:** installable and offline: `app/manifest.ts`, icons in `public/icons/`, `out/sw.js` from `scripts/build-sw.mjs`, registered (production only) by `shell/pwa-update.tsx`, which offers "Reload" when a new version is ready. The worker never touches Firebase traffic or `/__/` (sign-in). Test with `npm run build` and a static server on `out/`, not `next dev`.
- **Deployment:** any static host (Vercel, Cloudflare Pages, Firebase Hosting, Netlify, GitHub Pages)

## Commands
- `npm run dev` — Start dev server
- `npm run build` — Static build to `out/`
- `npm run lint` — ESLint check
- `npm run typecheck` — TypeScript check
- `npm run check` — Run lint + typecheck + build

## Rules
- **Real React only.** State lives in components and hooks; no DOM scripts, no `innerHTML`, no `document.getElementById` to drive the UI.
- **Static hosting.** No server code, no API routes, no `next/headers`. Browser-only APIs (localStorage, sessionStorage, Web Audio) are read in effects, never during render.
- **Data goes through `src/lib/api`.** The mock answers today; `NEXT_PUBLIC_API_URL` switches to a real backend. Pages never call `fetch` directly.
- **Links respect the base path.** Use `next/link` and `useRouter`; never hard-code `/…` in `window.location` or plain `<a>` (GitHub Pages serves the site under `/<repo>`).
- **Don't change the look by accident.** Page CSS lives in `src/styles/pages/*.css`, scoped with `:where(html[data-page="x"])`. Fix only the element being worked on; don't restyle its neighbours.
- No pale-indigo backgrounds with blue text for states; use neutral surfaces with solid brand-blue accents.

## Code Style
- TypeScript strict mode, no `any`
- Named exports, PascalCase components, camelCase utils
- Tailwind utilities (v4 names: `shadow-xs`, `rounded-sm`, `shrink-0`, `outline-hidden`) or the scoped page CSS; inline styles only for dynamic values
- 2-space indentation, LF line endings
- Responsive: mobile-first

## Project Structure
```
src/
  app/                    # Routes; each page.tsx sets metadata and renders its View
  components/
    sites/scholia/        # App components: shell/, auth/, study-chat/, result/, and one folder per page
  hooks/                  # use-settings, use-theme, use-auth, use-ai-status, use-voice (Gemini TTS only), use-study-request, use-lesson
  lib/
    api/                  # Auth layer: firebase.ts (Firebase Auth, used when configured), mock.ts, http.ts for a backend
    library.ts            # Your study library: saved lessons, summaries, quizzes, decks (localStorage copy, opens offline)
    library-sync.ts       # Syncs the library to Firestore users/{uid}/library (merged by updatedAt; deletions via removeFromLibrary keep ids in scholia.library.deleted so the sync never brings them back; rules in firestore.rules)
    auth.ts               # Firebase Auth: a guest (anonymous) account on open; Google sign-in (linked to the guest, so the library stays) via lib/api/firebase.ts
    firestore.ts          # Firestore with the offline cache
    remote-config.ts      # Remote Config: the cloud model and lesson length (defaults in RC_DEFAULTS)
    ai/hybrid.ts          # Firebase AI Logic hybrid inference: generate() / generateJson() pick device or cloud, report where it ran
    ai/tts.ts             # Read aloud: Gemini TTS (cloud only) through Firebase AI Logic, streamed PCM into Web Audio; Remote Config `tts_model`
    ai/study.ts           # Summary, quiz and flashcard generators (JSON schemas + checks) used by useStudyRequest
    ai/lesson.ts          # Learn: outline, then one part at a time (typed blocks, one diagram, a check), plus "another way" / "deeper" rewrites; toDiagram/toBlock checks
    firebase.ts           # Firebase app + App Check, from NEXT_PUBLIC_FIREBASE_* (.env.example)
    on-device-ai.ts       # Gemini Nano status (not supported / not available / download), browserInfo(), computerInfo() and tryDeviceModel() for the setup checklist in Settings > AI (settings/device-setup.tsx: browser, this computer, download, try it; re-checks when the tab regains focus). computerInfo() ticks only what a page may read (OS via Client Hints, CPU cores, deviceMemory capped at 8, GPU name via WebGL); disk space and graphics memory stay "only Chrome can check". Flag steps link straight to chrome://flags/#prompt-api-for-gemini-nano and #optimization-guide-on-device-model, and never suggest BypassPerfRequirement
    read-file.ts          # Attachments to text, once, when attached (Home composer + study chat): TXT/MD as is; .docx unzipped in the browser; PDF text layer with pdf.js (worker bundled, precached for offline); images (and scanned PDFs) read by the AI via generate({ files }) with the user's preference (Nano takes JPEG/PNG; others are converted to JPEG); the text goes into the prompt, so tools, Learn parts and the library only ever see text
    routes.ts, storage.ts
  styles/                 # shell.css + pages/*.css
  types/                  # Shared TypeScript types
firebase.json             # Deploys auth providers, Firestore (eur3, rules), Remote Config and Hosting (out/): npx -y firebase-tools@latest deploy --only auth,firestore,remoteconfig,hosting
firestore.rules, remoteconfig.template.json
scripts/
  flatten-export-segments.mjs  # Post-build fix for Next's prefetch files on Windows builds
  build-sw.mjs                 # Post-build: Workbox writes out/sw.js, precaching the whole export so the app opens offline (PWA)
  build-icons.mjs              # `npm run icons`: PWA icons in public/icons/ from the favicon mark (run when the logo changes)
```

## Firebase products
AI Logic (hybrid inference for all four tools), App Check (reCAPTCHA Enterprise), Authentication (guest on open, then Google sign-in only, through Google's branded "Continue with Google" button in `auth/sign-in-dialog.tsx`; the profile photo is the Google account's, else the first letter of the name), Firestore (the library, per user) and Remote Config (`hybrid_cloud_model`, `lesson_max_parts`, `course_max_topics`, `tts_model`). Read Remote Config values with `rcString`/`rcNumber` at the moment they're used, never into a module-level constant, so real-time updates apply.

## How pages hand work to each other
Home saves a request in sessionStorage (`scholia.<tool>.request`) and navigates to the tool page; the AI pill in the composer (`home/ai-pick.tsx`) chooses where it runs: Hybrid (PREFER_ON_DEVICE), On-device (ONLY_ON_DEVICE) or Cloud (PREFER_IN_CLOUD), saved as `ai` on the request and in `scholia.ai.pick`, read by `preferFor`; a choice that can't run right now is greyed out with the reason and Hybrid applies; `useStudyRequest` reads it; when `fresh` is set it runs the tool's generator from `src/lib/ai/study.ts` and saves the result on the request (so a reload doesn't call the AI again) and in the library. **Every result has its own link** (`itemPath`: `/quiz/?id=<library id>`, read by `useItemId`): once the result is saved to the library the page swaps its URL to that link (`router.replace`) and drops the sessionStorage hand-off, so reload, Back and bookmarks open the same item, and the Library and sidebar Recent open items by link. The bare page (`/quiz/`) shows only a request still waiting to be written, never an old result: otherwise `EmptyResult` with the latest three of that kind (`result/recent-for-tool.tsx`). A link to an item not in this browser's library waits for the account sync, then says it isn't here (`missing`). There is no demo content. Result pages hand off the same way (quiz → flashcards, summary → learn via `scholia.learn.prefill`). **Learn** (`components/sites/scholia/learn/`) is a course page, not a chat: `useLesson` reads the Learn request and writes a roadmap (`generateCourseRoadmap`: as many topics as the subject needs, up to Remote Config `course_max_topics`; a bigger subject groups neighbouring members, never drops them). Each topic is a short lesson planned and written only when the learner opens it (`generateLessonOutline` with the roadmap, 2–`lesson_max_parts` parts, then each part); when the current topic is all written, the next topic's plan and first part are written ahead (`nextJob` in `use-lesson.ts`), nothing further. All through `lib/ai/lesson.ts` (hybrid, so Gemini Nano writes it on the device and offline when it can). The course is saved on the request (`course`: roadmap, each topic's lesson or null, the current topic) and in the library as parts arrive; an older saved `lesson` opens as a course of one topic (`lessonToCourse`), and a one-topic course looks like a plain lesson. Part goals are for the AI only and aren't shown; a topic shows its hook instead. A topic's lesson carries `outline.course` (title, index, topic headings) so its parts build on earlier topics and leave later ones alone. A part opens by placing itself in the lesson ("The second generation of computers, 1956–1963, …"; sequence topics get headings like "Generation 2: Transistors (1956–1963)"), defines its key terms (`define` blocks) before explaining how and why. It is typed blocks (text, definitions, short lists (a lead-in sentence and 2–7 "**Name**: a few words" items, for members/methods/causes; part 1's map of members is one), callouts, formula, worked steps revealed one at a time, code with a copy button, tables written as "a | b | c" rows), at most one diagram and a check question. **Diagrams are written by the model in formats real libraries draw** (`src/lib/diagram/libs.ts`, shown by `learn/lib-diagram.tsx`): **Mermaid** (MIT) for how things connect or happen in order (flowcharts, cycles, systems, sequences, timelines, mind maps, simple charts), **JSXGraph** (MIT; the model writes its JessieCode) for geometry, forces and function graphs, and **smiles-drawer** (MIT) for a molecule from its SMILES string. Each library loads only when a diagram needs it and works offline. The model never writes coordinates for structure diagrams and never writes SVG. Before a lesson part is shown, `diagramFaults()` draws its diagram off screen at phone and desktop widths and reports faults (the library rejects the code; for JSXGraph also words on words, a line through words, words across a circle's edge); a failure gets one redraw with the faults listed, then the diagram is dropped (logged as `[Scholia] part n: …`). A diagram that won't draw on screen is left out, and "Show the code" shows its code. Mermaid's SVG (sanitised by Mermaid's strict mode) is the second allowed `dangerouslySetInnerHTML`. The older app-drawn types (boxes, sketch, graph, flow, cycle, tree, parts, compare, timeline, bars, line) are no longer offered to the model but still draw in saved lessons; `npm run test:diagrams` covers them. Rich text takes ```` ```mermaid ````, ```` ```jsxgraph ```` and ```` ```molecule ```` fences too. A part about a named law states it in a define block (shown as "Law"/"Theorem"/"Principle") before explaining it. Never ask the model for SVG or images, and keep the response schema flat (nested typed arrays get rejected by the cloud as "too many states"). The empty Learn page shows one of the built-in sample lessons in `learn/samples.tsx`, a different one each visit. "Explain it another way" / "Go deeper" rewrite one part on request. Without a connection and without the on-device model, parts wait and are written when it comes back. **Rich text everywhere** (`components/sites/scholia/rich/rich-text.tsx`, styles in `src/styles/rich.css`): every AI text field can hold **bold**, `code` and maths in LaTeX (`$…$` inline, `$$…$$` display), and quiz questions, flashcard faces and summary points can also hold one fenced block (Learn has its own typed blocks, so lesson text is inline only): ```` ```python ```` code, ```` ```table ```` rows, ```` ```graph ```` (`y = x^2 - 4`, `x -3 3`, `point 2 0 root`, plotted by the app through the safe expression parser in `lib/math-expr.ts`, never `eval`) or ```` ```sketch ```` (the same shape lines as Learn). Use `<Rich>` where a block may appear and `<Bold>`/`<Inline>` for one line; `plain()` gives the words for reading aloud and copying. Maths is typeset by KaTeX (MIT, offline, `trust: false`); its output is the one place `dangerouslySetInnerHTML` is allowed. A lesson's formula block is LaTeX too. Read aloud uses only a Gemini TTS voice through Firebase AI Logic (`lib/ai/tts.ts`, cloud only, no browser voices); speakers are hidden offline, with "On-device only" on, or when Firebase isn't set up.
