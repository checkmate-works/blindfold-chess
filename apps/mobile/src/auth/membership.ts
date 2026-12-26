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

/**
 * The signed-in account's own picture, for what the server sends without an
 * author because the viewer wrote it. `undefined` until the account has
 * loaded, `null` when signed out.
 */
export function viewerAvatarUrl({
  status,
  account,
}: AuthState): string | null | undefined {
  return status === "signedIn" ? account?.avatarUrl : null;
}
