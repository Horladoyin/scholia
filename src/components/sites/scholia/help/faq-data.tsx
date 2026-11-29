import type { ReactNode } from "react";
import Link from "next/link";

export type FaqTopic = "start" | "tools" | "ai" | "offline" | "account" | "trouble";

export const FAQ_TOPICS: [FaqTopic | "all", string][] = [
  ["all", "All"],
  ["start", "Getting started"],
  ["tools", "Study tools"],
  ["ai", "On-device AI & privacy"],
  ["offline", "Offline & library"],
  ["account", "Account & data"],
  ["trouble", "Troubleshooting"],
];

export interface Faq {
  id: string;
  topic: FaqTopic;
  q: string;
  /** Plain text of the answer, for search */
  text: string;
  a: ReactNode;
}

export const FAQS: Faq[] = [
  {
    id: "q1",
    topic: "start",
    q: "What is Scholia?",
    text: "Scholia is a study helper with four tools: Learn writes you a step-by-step course, Summary shortens your notes, Quiz tests you on them and Flashcards turns them into cards. Summary, Quiz, Flashcards and the study chat run on the AI built into your browser when they can, so they are fast, private and work offline, and switch to the cloud when they can't. Learn writes whole courses, which is long work, so it runs in the cloud.",
    a: (
      <>
        Scholia is a study helper with four tools: <b>Learn</b> writes you a step-by-step lesson, <b>Summary</b> shortens your notes, <b>Quiz</b> tests you on them and <b>Flashcards</b> turns them into cards.
        Summary, Quiz, Flashcards and the study chat run on the AI built into your browser when they can, so they are fast, private and work offline, and switch to the cloud when they can’t. Learn writes whole courses, which is long work, so it runs in the cloud.
      </>
    ),
  },
  {
    id: "q2",
    topic: "start",
    q: "Do I need an account?",
    text: "No. Everything works as a guest, and your library is saved on this device. Create an account only if you want to back up your library and use it on your other devices.",
    a: <>No. Everything works as a guest, and your library is saved on this device. Create an account only if you want to back up your library and use it on your other devices.</>,
  },
  {
    id: "q3",
    topic: "start",
    q: "How do I start?",
    text: "Pick a tool from the tabs above the input box (or from Study tools in the sidebar), type or paste your text, and press the arrow button. Not sure what to try? Click one of the Try an example cards under the input box.",
    a: (
      <>
        Pick a tool from the tabs above the input box (or from <b>Study tools</b> in the sidebar), type or paste your text, and press the arrow button. Not sure what to try? Click one of the <b>Try an example</b> cards
        under the input box.
      </>
    ),
  },
  {
    id: "q4",
    topic: "tools",
    q: "What is the difference between the four tools?",
    text: "Learn: ask about a topic or paste your notes and get a lesson in parts, with diagrams, worked examples and a quick check after each part. Ask for any part to be explained another way or in more depth. Summary: paste notes or an article and get the key points. Quiz: paste notes and answer questions about them, with an explanation for each mistake. Flashcards: paste terms or notes and get a deck of cards to study.",
    a: (
      <ul>
        <li>
          <b>Learn</b>: ask about a topic or paste your notes and get a lesson in parts, with diagrams, worked examples and a quick check after each part. Ask for any part to be explained another way or in more depth.
        </li>
        <li>
          <b>Summary</b>: paste notes or an article and get the key points.
        </li>
        <li>
          <b>Quiz</b>: paste notes and answer questions about them, with an explanation for each mistake.
        </li>
        <li>
          <b>Flashcards</b>: paste terms or notes and get a deck of cards to study.
        </li>
      </ul>
    ),
  },
  {
    id: "q5",
    topic: "tools",
    q: "Can I use a file or a photo instead of pasting text?",
    text: "Yes. Choose Document (PDF, Word, TXT or Markdown) or Image (a photo of your notes or a slide) at the top of the input box, then drop the file in or browse for it. You can also drag a file straight onto the box. In Text, use the mic to speak your question. Learn takes text or a document; Summary, Quiz and Flashcards also take images.",
    a: (
      <>
        Yes. Choose <b>Document</b> (PDF, Word, TXT or Markdown) or <b>Image</b> (a photo of your notes or a slide) at the top of the input box, then drop the file in or browse for it. You can also drag a file straight onto
        the box. In <b>Text</b>, use the mic to speak your question. Learn takes text or a document; Summary, Quiz and Flashcards also take images.
      </>
    ),
  },
  {
    id: "q6",
    topic: "tools",
    q: "How do I change quiz length or how detailed answers are?",
    text: "Open Settings → Study. You can choose the explanation level, the number of quiz questions, the number of cards per set and which tool opens first.",
    a: (
      <>
        Open <Link href="/settings/#study">Settings → Study</Link>. You can choose the explanation level, the number of quiz questions, the number of cards per set and which tool opens first.
      </>
    ),
  },
  {
    id: "q7",
    topic: "ai",
    q: 'What does "On-device" mean?',
    text: "It means the AI model built into your browser handles your request on your own computer. Nothing is sent over the internet, answers come back quickly, and it keeps working when you are offline.",
    a: <>It means the AI model built into your browser handles your request on your own computer. Nothing is sent over the internet, answers come back quickly, and it keeps working when you are offline.</>,
  },
  {
    id: "q8",
    topic: "ai",
    q: "When does Scholia use the cloud?",
    text: "Only when the built-in model is not available on your device, for example on an older computer or a browser without it. Scholia then switches to the cloud automatically so you can keep studying. The status label next to the input box shows which one is in use.",
    a: (
      <>
        Only when the built-in model is not available on your device, for example on an older computer or a browser without it. Scholia then switches to the cloud automatically so you can keep studying. The status label next
        to the input box shows which one is in use.
      </>
    ),
  },
  {
    id: "q9",
    topic: "ai",
    q: "Can I stop Scholia from using the cloud?",
    text: "Yes. Turn on On-device only in Settings. Scholia then uses only the AI built into your browser, and your notes, questions and answers never leave your device. If the built-in model is not ready, study tools wait until it is.",
    a: (
      <>
        Yes. Turn on <Link href="/settings/#ai">On-device only</Link> in Settings. Scholia then uses only the AI built into your browser, and your notes, questions and answers never leave your device. If the built-in model is
        not ready, study tools wait until it is.
      </>
    ),
  },
  {
    id: "q10",
    topic: "ai",
    q: "Is my data private?",
    text: "When Gemini Nano writes something in your browser, your notes aren't sent to any AI service. If a request goes to Gemini in the cloud instead, Scholia sends just that request's text and files, nothing else from your library. Your saved library is copied to your account so it shows up on your other devices. To keep the AI on this device, switch on On-device only in Settings → AI & inference.",
    a: (
      <>
        When Gemini Nano writes something in your browser, your notes aren&apos;t sent to any AI service. If a request goes to Gemini in the cloud instead, Scholia sends just that request&apos;s text and files, nothing else from your library. Your saved library is copied to your account so it shows up on your other devices. To keep the AI on this device, switch on On-device only in{" "}
        <Link href="/settings/#ai">{"Settings → AI & inference"}</Link>.
      </>
    ),
  },
  {
    id: "q11",
    topic: "offline",
    q: "Does Scholia work offline?",
    text: "Yes, as long as the built-in model is ready on your device. Summary, Quiz, Flashcards and the study chat keep working, and everything in your Library opens without a connection, including courses you've made. Learn needs a connection to write a new course.",
    a: (
      <>
        Yes, as long as the built-in model is ready on your device. Summary, Quiz, Flashcards and the study chat keep working, and everything in your <Link href="/library/">Library</Link> opens without a connection, including courses you’ve made. Learn needs a connection to write a new course.
      </>
    ),
  },
  {
    id: "q12",
    topic: "offline",
    q: "Where is my work saved?",
    text: "Everything you make is saved in your Library on this device. You can search it, filter it by tool and sort it.",
    a: (
      <>
        Everything you make is saved in your <Link href="/library/">Library</Link> on this device. You can search it, filter it by tool and sort it.
      </>
    ),
  },
  {
    id: "q13",
    topic: "account",
    q: "How do I back up or move my library?",
    text: "Sign in to back up your library and use it on your other devices. You can also download a copy any time from Settings → Data & storage → Export library.",
    a: (
      <>
        Sign in to back up your library and use it on your other devices. You can also download a copy any time from <Link href="/settings/#data">{"Settings → Data & storage → Export library"}</Link>.
      </>
    ),
  },
  {
    id: "q14",
    topic: "account",
    q: "How do I clear my library?",
    text: "Go to Settings → Data & storage → Clear library. This deletes everything saved on this device and cannot be undone, so export a copy first if you want to keep it.",
    a: (
      <>
        Go to <Link href="/settings/#data">{"Settings → Data & storage → Clear library"}</Link>. This deletes everything saved on this device and cannot be undone, so export a copy first if you want to keep it.
      </>
    ),
  },
  {
    id: "q15",
    topic: "account",
    q: "Will logging out delete my library?",
    text: "No. Your library is saved in your account, so it stays safe. When you log out, Scholia removes it from this browser so the next person using it can’t see it. Log in again on any device to get it back.",
    a: <>No. Your library is saved in your account, so it stays safe. When you log out, Scholia removes it from this browser so the next person using it can’t see it. Log in again on any device to get it back.</>,
  },
  {
    id: "q16",
    topic: "trouble",
    q: 'The status says "Cloud" instead of "On-device". Why?',
    text: "The built-in model is not available on this device yet. It may still be downloading, your browser may not support it, or your computer may not meet its requirements. Scholia keeps working through the cloud in the meantime. Check Settings → AI & inference to see the model status.",
    a: (
      <>
        The built-in model is not available on this device yet. It may still be downloading, your browser may not support it, or your computer may not meet its requirements. Scholia keeps working through the cloud in the
        meantime. Check <Link href="/settings/#ai">{"Settings → AI & inference"}</Link> to see the model status.
      </>
    ),
  },
  {
    id: "q17",
    topic: "trouble",
    q: "Which browsers support on-device AI?",
    text: "The built-in model works in recent versions of Google Chrome on desktop computers with enough free disk space and memory. On other browsers or devices, Scholia uses the cloud instead.",
    a: <>The built-in model works in recent versions of Google Chrome on desktop computers with enough free disk space and memory. On other browsers or devices, Scholia uses the cloud instead.</>,
  },
  {
    id: "q18",
    topic: "trouble",
    q: "An answer looks wrong. What should I do?",
    text: "AI can make mistakes. Check important facts against your course material, try asking again with more detail, or switch the explanation level in Settings → Study.",
    a: (
      <>
        AI can make mistakes. Check important facts against your course material, try asking again with more detail, or switch the explanation level in <Link href="/settings/#study">Settings → Study</Link>.
      </>
    ),
  },
];
