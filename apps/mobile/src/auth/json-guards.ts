import type {
  MobileLeaderboardPlayer,
  MobileTitledPositionSummary,
} from "@blindfold-chess/features/mobile-api";

/**
 * Shape checks the feature API modules run on a JSON body before trusting
 * it. The body arrives as `unknown`; these narrow it one field at a time.
 */

/**
 * Any non-null object, arrays included: a field check on the result still
 * rejects an array, so the API modules have never needed to exclude it.
 */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** The `{ id, title, fen }` card the puzzle and memory-position lists send. */
export function isTitledPositionSummary(
  v: unknown,
): v is MobileTitledPositionSummary {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.title === "string" &&
    typeof v.fen === "string"
  );
}

/**
 * Whether a page's `likeCount` (`MobileLikeCount`) is absent, as from a
 * server older than the field, or a count.
 */
export function hasOptionalLikeCount(v: Record<string, unknown>): boolean {
  return v.likeCount === undefined || typeof v.likeCount === "number";
}

/**
 * Another member as the server names them, rebuilt from the fields the app
 * draws: the id, the two names and the avatar. A field the server may add
 * later is not carried over: the app shows of another member only what passed
 * a check when it was written, so nothing else of theirs reaches a component.
 *
 * `avatarUrl` is the one field a line does without: the server sends it only
 * for an avatar that passed its image check, and an older server sends none.
 * Anything but a string reads as no avatar (null) instead of failing the
 * member, since the line then draws the placeholder and names the right
 * member all the same.
 *
 * `undefined` when `value` is not a member, `null` included: where the server
 * may send `null` for a member it does not name, the caller reads that first.
 */
export function parseMobilePlayer(
  value: unknown,
): MobileLeaderboardPlayer | undefined {
  if (!isRecord(value)) return undefined;
  const { userId, username, displayName } = value;
  if (
    typeof userId !== "string" ||
    typeof username !== "string" ||
    (displayName !== null && typeof displayName !== "string")
  ) {
    return undefined;
  }
  const avatarUrl =
    typeof value.avatarUrl === "string" ? value.avatarUrl : null;
  return { userId, username, displayName, avatarUrl };
}
