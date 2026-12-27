import type { MobileLeaderboardPlayer } from '@blindfold-chess/features/mobile-api';

import { checkedAvatarUrlOrNull } from '@/lib/db/profile-select';
import { profiles } from '@/lib/db/schema';

/** What a query reads of the member a row is about. */
export type MobilePlayerRow = {
  /** `null` once the account is deleted. */
  userId: string | null;
  /** `null` when the member may not be named (a private profile). */
  username: string | null;
  displayName: string | null;
  /**
   * The avatar only if its image check passed (`checkedAvatarUrlOrNull`).
   * Never the profile's plain `avatarUrl`, which no check stands behind.
   */
  checkedAvatarUrl?: string | null;
};

/**
 * The select columns behind a {@link MobilePlayerRow}, and `bannedAt`, which
 * decides whether the member may be shown at all. The `userId` stays with the
 * query, since each table names its author's column differently.
 *
 * Needs `profiles` left-joined on `presentableProfileJoinOn`, so that a
 * private or deleted profile reads as no name.
 */
export const mobilePlayerColumns = () => ({
  username: profiles.username,
  displayName: profiles.displayName,
  checkedAvatarUrl: checkedAvatarUrlOrNull(),
  bannedAt: profiles.bannedAt,
});

/**
 * Another member as the app is sent them, or `null` for one who cannot be
 * named. An unnamed member gets no `userId` either: there is no name to
 * report or block, and an id would let the app link their rows.
 *
 * Built field by field from an allow-list. A row may carry more columns at
 * run time than its type declares, and spreading it would put them on the
 * wire; the app may show of another member only what was checked when it was
 * written. Whether the viewer may be shown this member at all (their own
 * row, blocks, bans, reports) is the caller's to decide first.
 */
export function toMobilePlayer(row: MobilePlayerRow): MobileLeaderboardPlayer | null {
  if (row.userId === null || row.username === null) return null;
  return {
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.checkedAvatarUrl ?? null,
  };
}
