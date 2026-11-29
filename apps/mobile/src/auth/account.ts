import { callMobileApi, errorCodeOf, type ApiFailure } from "./api-client";

/** `GET /api/mobile/v1/me`. */
export type MobileAccount = {
  userId: string;
  email: string | null;
  username: string | null;
  /** The avatar's public URL; null for none, absent from older servers. */
  avatarUrl?: string | null;
  /**
   * Opted out of the public leaderboards (scores are still recorded).
   * Absent from servers older than the field.
   */
  hiddenFromLeaderboard?: boolean;
  banned: boolean;
  /** Absent from servers older than the app (the fields were added later). */
  totalExp?: number;
  level?: number;
  /** Highest dojo rank achieved (`5kyu` … `1dan`), or null for none. */
  highestRank?: string | null;
};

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
  MobileAccount | { error: ApiFailure | "serverError" }
> {
  const response = await callMobileApi("/me");
  if (typeof response === "string") return { error: response };
  if (!response.ok) return { error: "serverError" };
  const body: unknown = await response.json().catch(() => undefined);
  return isAccount(body) ? body : { error: "serverError" };
}

/**
 * Sets the username (`POST /username`). Returns null on success, or the
 * web's error code (`username_taken`, `username_invalid_chars`, …).
 */
export async function submitUsername(username: string): Promise<string | null> {
  const response = await callMobileApi("/username", {
    method: "POST",
    body: { username },
  });
  if (typeof response === "string") return response;
  if (response.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "serverError";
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
  if (typeof response === "string") return response;
  if (response.ok) return null;
  return (await errorCodeOf(response)) ?? "serverError";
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
  if (typeof response === "string") return response;
  if (response.ok) return null;
  return (await errorCodeOf(response)) ?? "serverError";
}
