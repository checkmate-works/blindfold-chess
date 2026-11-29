import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MobileAccount } from "./account";

/**
 * The last account `/me` answered, kept on the device so that the screens
 * drawn from it (home's next-rank card, mypage, the dojo) open with the
 * player's own rank and name on a cold start instead of a guest's view that
 * changes once the request answers.
 *
 * @description
 * It is for drawing only and is always replaced by the next answer from the
 * server; nothing decides access from it. The email is left out (the only
 * screen showing one reads it from the session), so the copy holds no more
 * than the player sees on mypage. It is read only for the user it was
 * written for, and removed when the session ends, so a shared device never
 * shows one account under another.
 *
 * The key carries a version: bump it if `MobileAccount` changes shape.
 */
const STORAGE_KEY = "ACCOUNT_SNAPSHOT_V1";

function isSnapshot(v: unknown): v is MobileAccount {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.userId === "string" &&
    (r.username === null || typeof r.username === "string") &&
    typeof r.banned === "boolean" &&
    (r.hiddenFromLeaderboard === undefined ||
      typeof r.hiddenFromLeaderboard === "boolean") &&
    (r.avatarUrl === undefined ||
      r.avatarUrl === null ||
      typeof r.avatarUrl === "string") &&
    (r.totalExp === undefined || typeof r.totalExp === "number") &&
    (r.level === undefined || typeof r.level === "number") &&
    (r.highestRank === undefined ||
      r.highestRank === null ||
      typeof r.highestRank === "string")
  );
}

/** The copy for `userId`, or undefined when there is none for that user. */
export async function readAccountSnapshot(
  userId: string,
): Promise<MobileAccount | undefined> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  if (stored === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    return isSnapshot(parsed) && parsed.userId === userId ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function saveAccountSnapshot(account: MobileAccount): Promise<void> {
  const { email: _email, ...rest } = account;
  return AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...rest, email: null }),
  ).catch(() => undefined);
}

export function clearAccountSnapshot(): Promise<void> {
  return AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
}
