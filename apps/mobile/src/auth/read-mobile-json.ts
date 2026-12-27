import {
  callMobileApi,
  failureCodeOf,
  type ApiFailure,
  type MobileApiInit,
} from "./api-client";
import type { LoadResult } from "../lib/use-fetched-record";
import { isRecord } from "./json-guards";

/**
 * Why {@link readMobileJson} has no body to hand back: the call produced no
 * response ({@link ApiFailure}), or the server answered with a non-2xx
 * `status` (`serverError`).
 */
export type MobileJsonFailure =
  | { readonly error: ApiFailure; readonly status?: undefined }
  | { readonly error: "serverError"; readonly status: number };

/**
 * A {@link MobileJsonFailure} without its `status`: the shape the feature API
 * modules hand to their screens when they pass the failure through as is.
 * Screens only tell "signed out", "offline", "unavailable" and "the server
 * answered wrongly" apart, so the HTTP status stays behind in the API module
 * (which reads it itself where a 404 means something, e.g. `"notFound"`).
 */
export type MobileReadFailure = { error: ApiFailure | "serverError" };

/**
 * Calls the mobile API and reads a 2xx response's JSON body — `undefined`
 * when the body is not JSON, which the caller's own shape check rejects.
 *
 * Each feature's API module still decides what a failure means for its
 * screen: pass the `error` through, collapse it to `"failed"`, or read a 404
 * `status` as `"notFound"`. A call that needs the error code of a non-2xx
 * body uses {@link requestMobileJson}.
 */
export async function readMobileJson(
  ...args: [path: string, init?: MobileApiInit]
): Promise<{ readonly body: unknown } | MobileJsonFailure> {
  const response = await callMobileApi(...args);
  if (typeof response === "string") return { error: response };
  if (!response.ok) return { error: "serverError", status: response.status };
  return { body: await response.json().catch(() => undefined) };
}

/**
 * Reads one record for a detail screen: what `parse` makes of a 2xx body,
 * `"notFound"` for a 404 (the record does not exist or is not one the viewer
 * may see), and `"failed"` for anything else, a body `parse` rejects with
 * `null` or `undefined` included. Never rejects.
 */
export async function readMobileRecordOrNotFound<T>(
  parse: (body: unknown) => T | null | undefined,
  ...args: [path: string, init?: MobileApiInit]
): Promise<LoadResult<T>> {
  const result = await readMobileJson(...args);
  if ("error" in result) return result.status === 404 ? "notFound" : "failed";
  return parse(result.body) ?? "failed";
}

/**
 * Calls the mobile API, for a read or a write whose caller acts on why it
 * was refused, and reads its 2xx JSON body (`undefined` when it has none);
 * the error code otherwise. The server answers such a refusal with a code in
 * a non-2xx body, which `failureCodeOf` reads and {@link readMobileJson}
 * drops.
 */
export async function requestMobileJson(
  ...args: [path: string, init?: MobileApiInit]
): Promise<{ readonly body: unknown } | { readonly error: string }> {
  const response = await callMobileApi(...args);
  const error = await failureCodeOf(response);
  if (error !== null || typeof response === "string") {
    return { error: error ?? "serverError" };
  }
  return { body: await response.json().catch(() => undefined) };
}

/**
 * {@link requestMobileJson} for a route that always answers an object: a 2xx
 * without one is a `serverError`, not a success.
 */
export async function writeMobileRecord(
  path: string,
  init: MobileApiInit,
): Promise<
  { readonly body: Record<string, unknown> } | { readonly error: string }
> {
  const result = await requestMobileJson(path, init);
  if ("error" in result) return result;
  return isRecord(result.body)
    ? { body: result.body }
    : { error: "serverError" };
}

/**
 * POSTs a new record to a route that answers with its `id`: that id, or the
 * code of the refusal. A 2xx without an id is a `serverError`.
 */
export async function createMobileRecord(
  path: string,
  body: MobileApiInit["body"],
): Promise<{ readonly id: string } | { readonly error: string }> {
  const result = await writeMobileRecord(path, { method: "POST", body });
  if ("error" in result) return result;
  return typeof result.body.id === "string"
    ? { id: result.body.id }
    : { error: "serverError" };
}
