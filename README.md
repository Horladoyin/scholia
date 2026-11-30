# Scholia

**Study with AI that runs on your own computer.** Type a topic or paste your notes, and Scholia writes you a one-page study guide, a quiz or a set of flashcards. Gemini Nano does the work inside Chrome when it can, and Gemini in the cloud steps in when it can't, through Firebase AI Logic hybrid inference.

- **Live app:** https://scholia-study-de33c.web.app
- **Demo video:** https://www.youtube.com/watch?v=jmv8NXFqCfY
- **Built for:** #BuildHybridAI 2026, Web (Chrome) category

| Home | A study guide written on the device | Guided setup in Settings |
|---|---|---|
| ![Scholia's Home page](docs/screenshots/home.png) | ![A study guide written by Gemini Nano on the device](docs/screenshots/study-guide.png) | ![The Gemini Nano setup checklist in Settings](docs/screenshots/settings.png) |

## Why Scholia

Students revise in places with patchy internet, on notes they would rather keep to themselves, and often without money for a paid AI plan. Most AI study tools need all three: a connection, a copy of your notes on someone's server and a subscription.

Scholia turns that around. When Chrome's built-in model is ready, a study guide, quiz or deck is written on the student's own machine: it costs nothing per request, works offline and the notes never go to an AI service. When the device can't do it (an older laptop, another browser, a language Gemini Nano doesn't write yet), the same request quietly runs in the cloud instead, and the app says so. The student always gets an answer and always knows where it came from.

## What it does

| Tool | What you get |
|---|---|
| **Study guide** | One page on a topic or from your notes, laid out like a good revision sheet: the core concept, a table of the main types or stages, the key formulas with what each variable means, and exam takeaways. Hand it on to a quiz or flashcards in one click. |
| **Quiz** | 5 to 20 questions at three difficulty levels, marked as you go. |
| **Flashcards** | 10 to 30 cards to flip, shuffle and study. |
| **Library** | Everything you made, saved in the browser and synced to your account, so it opens offline and on your other devices. Every item has its own link. |
| **Study chat** | Ask follow-up questions about any study guide, quiz or deck. |

**Attach your own material** to any tool: PDF, Word (.docx), TXT, Markdown or an image. Each file is turned into text as soon as it's attached. PDFs (with pdf.js) and Word files are read in the browser, offline. Images are read by the AI, by Gemini Nano on the device when it can, and the cloud otherwise. A scanned PDF goes to Gemini in the cloud, since Gemini Nano doesn't take PDFs. ([`src/lib/read-file.ts`](src/lib/read-file.ts))

Also: maths typeset with KaTeX, read-aloud with a Gemini TTS voice, and light and dark themes.

## Offline first

Scholia is an installable app (PWA) built to keep working when the connection doesn't.

- **The whole app is saved on the device.** A service worker ([`scripts/build-sw.mjs`](scripts/build-sw.mjs), Workbox) stores every page, script, font and the PDF reader the first time you visit, so Scholia opens with no internet at all. Install it from Chrome's address bar and it runs in its own window like a desktop app.
- **The AI is on the device too.** With Gemini Nano downloaded, study guides, quizzes, flashcards and the study chat are all written offline.
- **Your work is too.** The library is kept in the browser and in Firestore's offline cache. Everything you've made opens offline, and changes sync to your account when you're back online.
- **Your files are read in the browser.** PDFs and Word files are turned into text on the device, without a connection.
- **Updates are never forced.** When a new version is ready, a banner offers **Reload**, so a study session is never cut off. The service worker never touches Firebase or sign-in traffic.

## How it uses Firebase AI Logic

All three tools and the study chat go through one module, [`src/lib/ai/hybrid.ts`](src/lib/ai/hybrid.ts). It imports `firebase/ai`, creates the model with `getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams })` and calls it at runtime with `generateContentStream` / `generateContent`. Each answer reports `inferenceSource`, which the app shows as "On-device" or "Cloud".

| Where it runs | Inference mode | When |
|---|---|---|
| **Hybrid** (default) | `PREFER_ON_DEVICE` | Gemini Nano writes it; the cloud takes over if the device can't |
| **Cloud** | `PREFER_IN_CLOUD` | The student picks Cloud, or a long question in the study chat |
| **Cloud only** | `ONLY_IN_CLOUD` | Long documents, and the cloud writing what Gemini Nano couldn't. If the cloud fails, Scholia's own guarded fallback runs on the device, never the SDK's unguarded one |
| **On-device only** | `ONLY_ON_DEVICE` | The "On-device only" setting: nothing is ever sent to the cloud |

The student chooses per request with the AI pill in the composer, and the sidebar shows live status for the on-device model, the cloud and the internet connection.

**Where each feature runs.** Gemini Nano handles the everyday work, fast, private and free; the cloud takes the heavy lifting.

| Feature | Runs on | Model |
|---|---|---|
| Study guide, Quiz, Flashcards | Device + cloud | Gemini Nano / Gemini (cloud) |
| Study chat | Device + cloud | Gemini Nano / Gemini (cloud) |
| Reading an image you attach | Device + cloud | Gemini Nano (JPEG, PNG) / Gemini (cloud) |
| Reading a PDF or Word file | In the browser | pdf.js and a .docx reader, no AI needed |
| Long documents (over about 6,000 characters) | Cloud | Gemini, which reads the whole file |
| Scanned PDFs | Cloud | Gemini vision |
| Output in languages beyond English, Spanish and Japanese | Cloud | Gemini |
| Read aloud | Cloud | Gemini TTS |

Structured output keeps the results reliable on both models. Study guides, quizzes and decks are requested as JSON with a schema ([`src/lib/ai/study.ts`](src/lib/ai/study.ts)), and every answer is checked piece by piece before it is shown: a table row with the wrong number of cells, a formula that isn't one or a cut-off sentence is dropped, and loosely written LaTeX (`C_6H_12O_6`, `->`) is repaired.

**Short work on the device, long work in the cloud.** Scholia measures the request before choosing where it runs:
- **A long document** (more than about 6,000 characters, set in Remote Config) is read in full in the cloud, because Gemini Nano's context window is small. The AI pill says so before you send. Offline, or with "On-device only", Gemini Nano reads the start of the document, and the pill says that too.
- **The study chat:** a long question goes to the cloud.

**One feature, two prompts.** Study guide, Quiz and Flashcards send Gemini Nano a shorter prompt than the cloud. Nano gets inline formatting only and the part of the material it can take; the cloud gets the full rules and the whole document. The SDK takes a system prompt per side (`onDeviceParams.createOptions.initialPrompts` and `inCloudParams.systemInstruction`), and `generateJson` picks the request text and schema per side too.

**A guard on Gemini Nano.** Long JSON answers from Nano on a mid-range GPU can stall, so Scholia watches each answer as it streams. If it stops making progress or runs past a time limit (set in Remote Config), Scholia stops it and the cloud writes that step. With "On-device only", it tries once more on the device instead.

### Other Firebase products

| Product | Used for | Code |
|---|---|---|
| **App Check** (reCAPTCHA Enterprise) | Protects the AI quota; limited-use tokens on AI calls | [`src/lib/firebase.ts`](src/lib/firebase.ts) |
| **Authentication** | A guest account on first visit, upgraded to Google sign-in without losing the library | [`src/lib/auth.ts`](src/lib/auth.ts), [`src/lib/api/firebase.ts`](src/lib/api/firebase.ts) |
| **Cloud Firestore** | Syncs the library per user, with the offline cache on | [`src/lib/library-sync.ts`](src/lib/library-sync.ts), [`firestore.rules`](firestore.rules) |
| **Remote Config** | Cloud model, the long-document limit, Gemini Nano's time limit and the TTS model, all changed without a redeploy | [`src/lib/remote-config.ts`](src/lib/remote-config.ts), [`remoteconfig.template.json`](remoteconfig.template.json) |

## Try it (for judges)

1. Open **https://scholia-study-de33c.web.app** in **Google Chrome** on a desktop. No login is needed: you start as a guest. Signing in with Google is optional.
2. Pick a tool, try one of the examples under the box, and press the arrow.
3. Watch the sidebar's **AI status** and the label on the result: it tells you whether Gemini Nano or the cloud wrote it.

**To see on-device inference**, use Chrome 148 or later on Windows, macOS, Linux or a Chromebook Plus, with 22 GB of free disk space and either a GPU with more than 4 GB of memory or 16 GB of RAM and 4 CPU cores. **Settings › AI & inference** has a checklist that checks this computer, links to the two Chrome flags to turn on, and downloads the model. Without it, everything still works through the cloud.

To try offline: install the app from Chrome's address bar and, once the model is downloaded, turn off Wi-Fi, open Scholia and make a study guide. The sidebar shows Internet as Offline and the guide is still written. When a guide was written on the device and you're online, **Write it in the cloud** writes it again with Gemini in the cloud, so you can compare the two.

## Run it yourself

You need Node.js 24 (see `.nvmrc`) and a Firebase project on the free Spark plan.

### 1. Set up Firebase

```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use --add          # pick your project
npx -y firebase-tools@latest init ailogic       # turns on Firebase AI Logic (Gemini Developer API)
```

In the Firebase console:

- **Authentication:** turn on the **Anonymous** and **Google** providers.
- **Firestore:** create the database. The rules in `firestore.rules` let each user read and write only their own library.
- **App Check:** register the web app with **reCAPTCHA Enterprise**, and enforce it for Firebase AI Logic. For localhost, add a debug token under *Manage debug tokens*.

### 2. Add your web app's config

```bash
cp .env.example .env.local
npx -y firebase-tools@latest apps:sdkconfig WEB <APP_ID>   # copy the values into .env.local
```

The `NEXT_PUBLIC_FIREBASE_*` values are public client config: they ship in the browser bundle, and App Check is what protects the quota. Keep `.env.local` out of git (it is already ignored), and never commit an App Check debug token.

### 3. Run

```bash
npm install
npm run dev        # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Static site in `out/`, with a service worker for offline use |
| `npm run check` | Lint, type check, diagram tests and build |

## Deploy

`npm run build` writes a plain static site to `out/`, so no server is needed.

**Firebase Hosting** (used for the live app). This also publishes the auth settings, Firestore rules and Remote Config template:

```bash
npm run build
npx -y firebase-tools@latest deploy --only auth,firestore,remoteconfig,hosting
```

**Automatically on every push to `main`:** `.github/workflows/firebase-hosting.yml` runs the checks, builds and deploys to Firebase Hosting. It signs in to Google Cloud without a key, through Workload Identity Federation: GitHub's OIDC token is exchanged for a short-lived login as a service account with the **Firebase Hosting Admin** role, and the pool only accepts this repository. No secret is stored in GitHub. It needs the `NEXT_PUBLIC_*` values from `.env.example` under **Settings › Secrets and variables › Actions › Variables**. For your own fork, create a pool and provider for `https://token.actions.githubusercontent.com` limited to your repository, let it impersonate your service account, and change the two IDs in the workflow.

**GitHub Pages** (optional, run by hand): set **Settings › Pages › Source** to GitHub Actions, then run *Deploy to GitHub Pages* from the Actions tab. It uses the same variables. Add `<user>.github.io` to Authentication's authorised domains and to the reCAPTCHA key.

## Project layout

```
src/
  app/                   one route per page: home, guide, quiz, flashcards, library, settings, help, privacy
  components/sites/scholia/
                         the app's components: one folder per page, plus shell/, study-chat/, result/, rich/
  hooks/                 settings, theme, auth, AI status, read aloud, study requests
  lib/
    ai/hybrid.ts         Firebase AI Logic hybrid inference (every AI call goes through here)
    ai/study.ts          study guide, quiz and flashcard generators: JSON schemas and checks
    ai/rich-blocks.ts    checks for the diagrams and tables the AI writes inside text
    ai/tts.ts            read aloud with Gemini TTS
    firebase.ts          the Firebase app and App Check
    auth.ts, firestore.ts, library.ts, library-sync.ts, remote-config.ts
    on-device-ai.ts      Gemini Nano status and the setup checklist in Settings
    diagram/             Mermaid, JSXGraph and smiles-drawer loaders and checks
  styles/                page styles
scripts/                 post-build steps (service worker, export fix) and diagram tests
```

## Privacy

When Gemini Nano writes something, the notes stay in the browser. A cloud request sends only that request's text. The library is stored in the browser and copied to the user's own Firestore space, which no other user can read. The privacy policy is at [`/privacy`](https://scholia-study-de33c.web.app/privacy/).

## Good to know

- **On-device answers are a first draft.** Gemini Nano is a small model built to run on a laptop, so now and then it may slip on a detail, especially from a topic name alone. It does best with your own notes to work from. That's why every guide written on the device is labelled, and why **Write it in the cloud** is one click away for a second opinion in a few seconds.
- **Long documents go to the cloud.** Gemini Nano has a small context window, so it can't take in a whole chapter or a long PDF at once. When you're online, Scholia sends long documents to Gemini in the cloud to be read in full, and tells you before you send. Offline, or with On-device only, Gemini Nano works from the start of the document.
- **Speed depends on the computer.** On a mid-range GPU (GTX 1650), a guide usually takes under a minute on the device and about 4 seconds in the cloud. Faster hardware brings the device time down, and Scholia picks the cloud for you whenever the device isn't ready.

## Built with

Firebase (AI Logic, App Check, Authentication, Firestore, Remote Config, Hosting), Next.js 16, React 19, TypeScript and Tailwind CSS v4. Diagrams and maths use the open-source libraries Mermaid, JSXGraph, smiles-drawer and KaTeX; PDFs are read with pdf.js.

Scholia was built during the #BuildHybridAI 2026 submission period (Nov 11 to Nov 30, 2026), with Claude Code and the Firebase Agent Skills.

## License

Copyright 2026 The Scholia Authors. Licensed under the [Apache License 2.0](LICENSE).
