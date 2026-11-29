import Link from "next/link";
import type { ReactNode } from "react";
import { PageMotif } from "@/components/sites/scholia/shell/page-motif";

/** The privacy policy: what Scholia keeps, what it sends where, and how to remove it. Linked from Google's sign-in screen. */

const UPDATED = "November 28, 2026";
const CONTACT = "scholiaweb@gmail.com";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <h2 className="mt-10 mb-3 text-xl font-semibold tracking-tight text-brand-dark dark:text-white">{title}</h2>
      <div className="space-y-3 text-[15px] leading-relaxed text-gray-700 dark:text-gray-300">{children}</div>
    </section>
  );
}

function Items({ children }: { children: ReactNode }) {
  return <ul className="list-disc pl-5 space-y-2 marker:text-gray-400">{children}</ul>;
}

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-primary dark:text-indigo-300 underline underline-offset-2 hover:no-underline">
    {children}
  </a>
);

export function PrivacyView() {
  return (
    <div className="bg-main-wrapper min-h-full">
      <PageMotif centered />
      <main className="w-full relative z-10 py-10">
        <article className="mx-auto w-full max-w-3xl px-4 md:px-8">
          <header className="text-center mb-8">
            <h1 className="mb-2 text-[2rem] leading-tight font-serif font-medium tracking-tight text-brand-dark dark:text-white">Privacy policy</h1>
            <p className="text-gray-500 dark:text-gray-400">Last updated {UPDATED}</p>
          </header>

          <div className="rounded-xl border border-gray-200 dark:border-surface-container-high bg-white dark:bg-surface-container p-5 text-[15px] leading-relaxed text-gray-700 dark:text-gray-300">
            Scholia is a study app built for the #BuildHybridAI hackathon. It runs AI on your device when it can and uses the cloud when it can’t. This page says what Scholia keeps, what leaves your device and where it goes, and how to remove it. Scholia has no ads, no analytics and no tracking, and never sells or shares your data.
          </div>

          <Section id="account" title="Your account">
            <p>
              When you open Scholia it signs you in as a guest: an anonymous account with a random ID, so your library has an owner. Nothing about you is attached to it.
            </p>
            <p>
              If you choose <strong>Continue with Google</strong>, Google shares your name, email address and profile picture with Scholia. They’re shown in the app so you know which account you’re using. Scholia never sees your Google password and asks for nothing else from your Google account.
            </p>
          </Section>

          <Section id="library" title="What Scholia keeps">
            <Items>
              <li>
                <strong>Your library:</strong> each lesson, summary, quiz and flashcard deck you make, together with what you asked for (the text you typed, or the text read from a file you added) and your progress. It’s kept in this browser so it opens offline, and in{" "}
                <A href="https://firebase.google.com/docs/firestore">Cloud Firestore</A> under your account so it’s backed up and reaches your other devices. Only your account can read it.
              </li>
              <li>
                <strong>Your settings</strong> (theme, language, On-device only and the rest) stay in this browser and aren’t uploaded.
              </li>
              <li>
                <strong>Files you add</strong> aren’t stored as files. Scholia keeps the text it read from them, as part of the request above.
              </li>
            </Items>
          </Section>

          <Section id="ai" title="Where the AI runs">
            <p>Every request runs in one of two places, and Scholia shows you which one: the label on the input box before you start, and a badge on the result.</p>
            <Items>
              <li>
                <strong>On your device:</strong> Gemini Nano, the model built into Chrome. Your request and the answer stay on your device. With <strong>On-device only</strong> turned on in Settings, nothing is ever sent to the cloud.
              </li>
              <li>
                <strong>In the cloud:</strong> when the on-device model isn’t available or can’t handle a request (a long document, a PDF, a language it doesn’t write), the request goes to a Gemini model through{" "}
                <A href="https://firebase.google.com/docs/ai-logic">Firebase AI Logic</A>. Google handles it under the <A href="https://ai.google.dev/gemini-api/terms">Gemini API terms</A>. Scholia doesn’t keep a separate copy beyond your library.
              </li>
              <li>
                <strong>Read aloud</strong> sends the text being read to a Gemini voice in the cloud. It’s hidden when you’re offline or On-device only is on.
              </li>
            </Items>
          </Section>

          <Section id="services" title="Other Google services Scholia uses">
            <Items>
              <li>
                <A href="https://firebase.google.com/docs/app-check">Firebase App Check</A> with reCAPTCHA Enterprise checks that requests come from the real Scholia app, which protects the AI from abuse. reCAPTCHA looks at signals from your browser to do this.
              </li>
              <li>
                <A href="https://firebase.google.com/docs/remote-config">Firebase Remote Config</A> tells the app settings such as which cloud model to use. It doesn’t receive your study content.
              </li>
              <li>Two fonts (one for code, one for icons) load from Google Fonts, which receives your IP address like any website you visit.</li>
            </Items>
            <p>
              These are Google services, covered by the <A href="https://policies.google.com/privacy">Google Privacy Policy</A> and{" "}
              <A href="https://firebase.google.com/support/privacy">Firebase’s privacy and security terms</A>.
            </p>
          </Section>

          <Section id="control" title="Removing your data">
            <Items>
              <li>Delete anything in your library with the trash button on its card. It’s removed from this browser and from your account.</li>
              <li>Logging out removes your library from this browser. It stays in your account until you delete it.</li>
              <li>
                To delete your whole account and everything in it, email <A href={`mailto:${CONTACT}`}>{CONTACT}</A> from the address you sign in with.
              </li>
            </Items>
          </Section>

          <Section id="contact" title="Contact">
            <p>
              Questions about this policy or your data: <A href={`mailto:${CONTACT}`}>{CONTACT}</A>. If this policy changes, the date at the top changes with it.
            </p>
          </Section>

          <p className="mt-12 text-sm text-gray-500 dark:text-gray-400">
            <Link href="/help/" className="text-brand-primary dark:text-indigo-300 hover:underline">
              Help &amp; FAQ
            </Link>
          </p>
        </article>
      </main>
    </div>
  );
}
