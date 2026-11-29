import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";

/**
 * The Firebase app, created once in the browser from NEXT_PUBLIC_FIREBASE_* (see .env.example).
 * Each variable is spelled out so Next can inline it into the static build.
 */

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const recaptchaSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

/** true once the project config is filled in */
export const firebaseConfigured = !!(config.apiKey && config.projectId && config.appId);

let app: FirebaseApp | null = null;

/** The app, or null on the server or before the project is configured */
export function firebaseApp(): FirebaseApp | null {
  if (typeof window === "undefined" || !firebaseConfigured) return null;
  if (app) return app;
  app = getApps()[0] ?? initializeApp(config);

  // App Check keeps other sites from spending this project's AI quota
  if (recaptchaSiteKey) {
    if (process.env.NODE_ENV === "development") {
      // Localhost can't pass reCAPTCHA: use a debug token (printed in the console, or a stable one from .env.local)
      (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
        process.env.NEXT_PUBLIC_APP_CHECK_DEBUG_TOKEN || true;
    }
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey), isTokenAutoRefreshEnabled: true });
  }
  return app;
}

export const appCheckEnabled = !!recaptchaSiteKey;
