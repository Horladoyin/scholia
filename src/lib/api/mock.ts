import type { AuthSession, User } from "@/types";
import { readJson, writeJson } from "@/lib/storage";
import { ApiError } from "./errors";
import type { Api } from "./index";

/** Frontend-only stand-in for the sign-in backend. Accounts live in this browser (localStorage). */

const USER_KEY = "mock_user";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// No photo: the account button shows the first letter of the name
const DEMO: User = { id: "demo-user", email: "demo@example.com", name: "Demo student" };

function session(user: User): AuthSession {
  writeJson(USER_KEY, user);
  return { token: "mock-" + Math.random().toString(36).slice(2), user };
}

const stored = () => readJson<User | null>(USER_KEY, null);

let announced = false;
async function network() {
  if (!announced) {
    announced = true;
    console.info("[mock-api] Frontend-only mode: sign-in calls are answered in the browser.");
  }
  await wait(120); // feel like a network call
}

export const mockApi: Api = {
  // Without Firebase there is no Google: "signing in" makes a demo account in this browser
  async google() {
    await network();
    return session(DEMO);
  },
  async me(token) {
    await network();
    const user = token ? stored() : null;
    if (!user) throw new ApiError("Not signed in.", 401, "1001");
    return user;
  },
  async logout() {
    await network();
  },
};
