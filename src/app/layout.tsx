import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AppShell } from "@/components/sites/scholia/shell/app-shell";
import "./globals.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

export const metadata: Metadata = {
  title: "Scholia",
  icons: {
    icon: { url: `${basePath}/favicon.svg`, type: "image/svg+xml" },
    apple: { url: `${basePath}/icons/apple-touch-icon.png`, sizes: "180x180" },
  },
  // Installed on iOS: open full screen like the other platforms
  appleWebApp: { capable: true, title: "Scholia", statusBarStyle: "default" },
};
// Inter for titles and text
// Font files ship with the app (@fontsource, OFL), so the build never needs to reach Google Fonts
const sans = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-app-sans",
  display: "swap",
});
// Roboto Medium, only for the "Continue with Google" button (Google's sign-in branding asks for it)
const googleFont = localFont({
  src: "../../node_modules/@fontsource/roboto/files/roboto-latin-500-normal.woff2",
  weight: "500",
  variable: "--font-google",
  display: "swap",
  preload: false,
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The title bar of the installed app, and the browser bar on Android
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121414" },
  ],
};

// Runs while the HTML is parsed, before the first paint: which page this is (page styles are
// scoped to html[data-page]), the saved theme, reduce motion, and the collapsed sidebar (so it never animates on load).
// Also: Firebase cancels some of its own requests on purpose (Remote Config's real-time connection when the tab is
// hidden, Firestore's WebChannel) without catching the abort, which surfaces as an uncaught "AbortError: signal is
// aborted without reason" (and in dev as an error overlay). An abort is a deliberate cancel, never a failure, so those
// are dropped; everything else goes through. It has to be here: listeners on window run in the order they're added,
// and this runs before any other script.
const HEAD = `(function(){try{var d=document.documentElement;var k=['library','learn','summary','quiz','flashcards','settings','help'];var p=location.pathname.split('/').filter(Boolean).pop()||'home';if(p==='privacy')p='help';if(k.indexOf(p)<0)p='home';d.setAttribute('data-page',p);var t=localStorage.getItem('theme')||'light';if(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))d.classList.add('dark');var s=JSON.parse(localStorage.getItem('scholia.settings')||'{}');if(s.reduceMotion)d.classList.add('reduce-motion');if(localStorage.getItem('sidebarCollapsed')==='1')d.classList.add('sb-collapsed');}catch(e){}var a=function(x){return !!x&&x.name==='AbortError'};var q=function(e){e.preventDefault();e.stopImmediatePropagation()};addEventListener('unhandledrejection',function(e){if(a(e.reason))q(e)});addEventListener('error',function(e){if(a(e.error))q(e)});})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${googleFont.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: HEAD }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- JetBrains Mono for code, loaded once for the whole app */}
        <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" rel="stylesheet" />
      </head>
      <body className="h-screen overflow-hidden">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
