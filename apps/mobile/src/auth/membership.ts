import type { AuthState } from "./use-auth";

/**
 * Whether the signed-in account is known to have a username, which the other
 * members' pages and rows require. False until the account has loaded.
 */
export function hasUsername({ status, account }: AuthState): boolean {
  return status === "signedIn" && typeof account?.username === "string";
}

/**
 * Whether the signed-in account may have a username: true also while the
 * account is still loading or failed to load, so a list can be asked for at
 * once and the server decides.
 */
export function mayHaveUsername({ status, account }: AuthState): boolean {
  return status === "signedIn" && account?.username !== null;
}
