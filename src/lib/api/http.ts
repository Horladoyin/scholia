import type { User } from "@/types";
import { ApiError } from "./errors";
import type { Api } from "./index";

interface ErrorBody {
  detail?: string | { code?: string; message?: string };
}

/** Real backend: JSON over HTTPS. Errors use the { detail: { code, message } } shape. */
export function httpApi(baseUrl: string): Api {
  const root = baseUrl.replace(/\/$/, "");

  async function call<T>(path: string, init: RequestInit & { token?: string | null } = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body) headers.set("Content-Type", "application/json");
    if (init.token) headers.set("Authorization", `Bearer ${init.token}`);
    const res = await fetch(root + path, { ...init, headers });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* no body */
    }
    if (!res.ok) {
      const detail = (data as ErrorBody | null)?.detail;
      const message = (typeof detail === "object" ? detail?.message : detail) || `Request failed (${res.status}).`;
      const code = typeof detail === "object" ? detail?.code ?? null : null;
      throw new ApiError(message, res.status, code);
    }
    return data as T;
  }
  const post = <T>(path: string, body: unknown, token?: string | null) =>
    call<T>(path, { method: "POST", body: JSON.stringify(body), token });

  return {
    // The backend runs Google's sign-in and comes back with #scholia_token=… (read in use-auth)
    google: () => {
      const url = new URL(`${root}/api/auth/google/login`);
      url.searchParams.set("next", location.pathname + location.search);
      window.location.assign(url);
      return new Promise(() => {});
    },
    me: async (token) => (await call<{ user: User }>("/api/auth/me", { token })).user,
    logout: async (token) => {
      await post("/api/auth/logout", {}, token);
    },
  };
}
