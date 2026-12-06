import type { MobileMeResponse } from "@blindfold-chess/features/mobile-api";

import { callMobileApi, failureCodeOf } from "./api-client";
import { readMobileJson, type MobileReadFailure } from "./read-mobile-json";

/**
 * `GET /api/mobile/v1/me`. The server's {@link MobileMeResponse} always
 * carries every field, but only four are required here. The other five —
 * the avatar, the leaderboard opt-out, total EXP, level and highest rank —
 * were added to the server after the app, so they are absent from servers
 * older than the field.
 */
export type MobileAccount = Pick<
  MobileMeResponse,
  "userId" | "email" | "username" | "banned"
> &
  Partial<
    Pick<
      MobileMeResponse,
      | "avatarUrl"
      | "hiddenFromLeaderboard"
      | "totalExp"
      | "level"
      | "highestRank"
    >
  >;

function isAccount(value: unknown): value is MobileAccount {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.userId === "string" &&
    (v.username === null || typeof v.username === "string") &&
    typeof v.banned === "boolean"
  );
}

export async function fetchAccount(): Promise<
  MobileAccount | MobileReadFailure
> {
  const result = await readMobileJson("/me");
  if ("error" in result) return { error: result.error };
  const body: unknown = result.body;
  return isAccount(body) ? body : { error: "serverError" };
}

/**
 * Sets the username, the display name and the country (`POST /username`).
 * Returns null on success, or the web's error code (`username_taken`,
 * `display_name_inappropriate`, `invalid_country`, …). An empty display
 * name is left out, and the server then uses the username for it; a null
 * country is left out and stays unset.
 */
export async function submitUsername(
  username: string,
  displayName: string,
  country: string | null = null,
): Promise<string | null> {
  const response = await callMobileApi("/username", {
    method: "POST",
    body: {
      username,
      ...(displayName ? { displayName } : {}),
      ...(country ? { country } : {}),
    },
  });
  return failureCodeOf(response);
}

/**
 * Deletes the signed-in account (`DELETE /account`). Returns null on
 * success, or why it did not happen: an `ApiFailure`, the server's code
 * (`banned`, `rateLimited`, `failed_to_cancel_subscription`, …), or
 * `serverError`. Only `failed_to_cancel_subscription` and
 * `failed_to_delete_auth_user` mean the account is certainly still there; for
 * the rest (a timeout, a 503) the server may have finished the deletion
 * without the answer arriving. The caller signs out after a success: the
 * server has already invalidated the user, so the stored session is no use.
 */
export async function deleteOwnAccount(): Promise<string | null> {
  const response = await callMobileApi("/account", { method: "DELETE" });
  return failureCodeOf(response);
}

/**
 * Shows or hides the signed-in user on the public leaderboards
 * (`POST /leaderboard-visibility`), the web's privacy setting. Returns null
 * on success, or why not: an `ApiFailure`, the server's code
 * (`username_required`, `banned`, …) or `serverError`.
 */
export async function submitLeaderboardHidden(
  hidden: boolean,
): Promise<string | null> {
  const response = await callMobileApi("/leaderboard-visibility", {
    method: "POST",
    body: { hidden },
  });
  return failureCodeOf(response);
}
