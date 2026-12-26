import { Platform } from "react-native";
import {
  TIME_ZONE_HEADER,
  currentTimeZone,
} from "@blindfold-chess/features/streak";

import { backendConfig, supabase } from "./supabase-client";

/**
 * Why a mobile API call produced no usable response:
 * - `signedOut` — no session, or the server rejected it even after a refresh.
 * - `offline` — the request never reached the server (or timed out).
 * - `unavailable` — the build has no backend configured.
 */
export type ApiFailure = "signedOut" | "offline" | "unavailable";

export type MobileApiInit = {
  readonly method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /**
   * Sent as JSON, except a `FormData`, which goes as multipart: fetch sets
   * its Content-Type, boundary included.
   */
  readonly body?: unknown;
  /** Sends no token: the endpoint is public. */
  readonly anonymous?: boolean;
  /**
   * Sends the token when there is a session and goes without one otherwise:
   * the endpoint is public, but answers a signed-in member more (a problem
   * of their own that is not featured).
   */
  readonly tokenOptional?: boolean;
};

const TIMEOUT_MS = 15_000;

async function send(
  path: string,
  init: MobileApiInit,
  token: string | undefined,
): Promise<Response | "offline"> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const multipart = init.body instanceof FormData;
  const json = init.body !== undefined && !multipart;
  const timeZone = currentTimeZone();
  try {
    return await fetch(`${backendConfig!.apiOrigin}/api/mobile/v1${path}`, {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/json",
        // Which app this is, for what the server records per platform: where
        // a member registered (signup_platforms), where a challenge was
        // started (challenge_attempts.platform) and where an activity log
        // entry came from (user_activity_log.metadata).
        "X-App-Platform": Platform.OS,
        // The day a result save counts as a practice day, and the "today"
        // the streak is counted to, are read on the server in this zone.
        ...(timeZone ? { [TIME_ZONE_HEADER]: timeZone } : {}),
        ...(json ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: multipart
        ? (init.body as FormData)
        : json
          ? JSON.stringify(init.body)
          : undefined,
      signal: controller.signal,
    });
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the web app's mobile API (`/api/mobile/v1<path>`) with the signed-in
 * user's access token. A 401 is retried once after refreshing the session:
 * the stored access token may have expired while the app was in the
 * background, before the auto-refresh ran. The response (any status) is
 * returned for the caller to read; only "no response" is a failure here.
 */
export async function callMobileApi(
  path: string,
  init: MobileApiInit = {},
): Promise<Response | ApiFailure> {
  if (!supabase || !backendConfig) return "unavailable";
  if (init.anonymous) return send(path, init, undefined);

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) {
    return init.tokenOptional ? send(path, init, undefined) : "signedOut";
  }

  const first = await send(path, init, session.access_token);
  if (first === "offline" || first.status !== 401) return first;

  const { data, error } = await supabase.auth.refreshSession();
  if (error || !data.session) return "signedOut";
  const second = await send(path, init, data.session.access_token);
  return second !== "offline" && second.status === 401 ? "signedOut" : second;
}

/** The `error` code of a JSON error body, if any. */
export async function errorCodeOf(
  response: Response,
): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null && "error" in body
      ? String((body as { error: unknown }).error)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What a call that sends nothing back on success resolves to: `null` for a
 * 2xx, the {@link ApiFailure} when there was no response, otherwise the
 * error body's code, or `"serverError"` when the body names none.
 */
export async function failureCodeOf(
  response: Response | ApiFailure,
): Promise<string | null> {
  if (typeof response === "string") return response;
  if (response.ok) return null;
  return (await errorCodeOf(response)) ?? "serverError";
}
