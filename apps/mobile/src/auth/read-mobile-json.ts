import {
  callMobileApi,
  type ApiFailure,
  type MobileApiInit,
} from "./api-client";

/**
 * Why {@link readMobileJson} has no body to hand back: the call produced no
 * response ({@link ApiFailure}), or the server answered with a non-2xx
 * `status` (`serverError`).
 */
export type MobileJsonFailure =
  | { readonly error: ApiFailure; readonly status?: undefined }
  | { readonly error: "serverError"; readonly status: number };

/**
 * Calls the mobile API and reads a 2xx response's JSON body — `undefined`
 * when the body is not JSON, which the caller's own shape check rejects.
 *
 * Each feature's API module still decides what a failure means for its
 * screen: pass the `error` through, collapse it to `"failed"`, or read a 404
 * `status` as `"notFound"`. Calls that read an error code from a non-2xx body
 * (sign-up, likes, avatar, the challenge finish) keep `callMobileApi`.
 */
export async function readMobileJson(
  ...args: [path: string, init?: MobileApiInit]
): Promise<{ readonly body: unknown } | MobileJsonFailure> {
  const response = await callMobileApi(...args);
  if (typeof response === "string") return { error: response };
  if (!response.ok) return { error: "serverError", status: response.status };
  return { body: await response.json().catch(() => undefined) };
}
