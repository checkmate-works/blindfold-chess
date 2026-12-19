import type {
  MobileAnnouncementComment,
  MobileLeaderboardPlayer,
} from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";

export type AnnouncementComment = MobileAnnouncementComment;

function asPlayer(value: unknown): MobileLeaderboardPlayer | null {
  if (!isRecord(value)) return null;
  const { userId, username, displayName } = value;
  if (
    typeof userId !== "string" ||
    typeof username !== "string" ||
    (displayName !== null && typeof displayName !== "string")
  ) {
    return null;
  }
  const avatarUrl =
    typeof value.avatarUrl === "string" ? value.avatarUrl : null;
  return { userId, username, displayName, avatarUrl };
}

/**
 * One comment of the answer, or `null` when it is not of the expected shape.
 *
 * The comment and its author are rebuilt from the fields the app draws, as a
 * leaderboard row's member is: a field the server may add later is not
 * carried over, so nothing of another member reaches a component but what
 * passed a check when it was written. Another member's comment needs an
 * author the line can name; the viewer's own carries none (the app names the
 * viewer from the account it holds), and one sent anyway is dropped.
 */
function asComment(value: unknown): AnnouncementComment | null {
  if (!isRecord(value)) return null;
  const { id, threadId, body, createdAt, edited, self } = value;
  if (
    typeof id !== "string" ||
    (threadId !== null && typeof threadId !== "string") ||
    typeof body !== "string" ||
    typeof createdAt !== "string" ||
    typeof edited !== "boolean" ||
    typeof self !== "boolean"
  ) {
    return null;
  }
  const author = self ? null : asPlayer(value.author);
  if (!self && author === null) return null;
  return { id, threadId, body, createdAt, edited, author, self };
}

/**
 * The comments under an announcement, as the signed-in member may see them
 * (`GET /announcements/[slug]/comments`): top-level comments oldest first,
 * each followed by its replies oldest first.
 *
 * The call carries the member's token: the server answers only a signed-in
 * member with a username, drops the comments of members either side has
 * blocked and the ones the viewer has reported, and sends only text that
 * passed its content check. The answer is never kept on the device: it is
 * other members' content, and each reading must reflect blocks and
 * deletions made since.
 *
 * Never rejects. "failed" covers no response, a non-2xx (signed out, no
 * username, suspended, an announcement gone), and a 2xx whose body has no
 * comment list. A comment missing a field is dropped rather than failing the
 * whole list.
 */
export async function fetchAnnouncementComments(
  slug: string,
  locale: string,
): Promise<AnnouncementComment[] | "failed"> {
  const result = await readMobileJson(
    `/announcements/${encodeURIComponent(slug)}/comments?locale=${encodeURIComponent(locale)}`,
  );
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isRecord(body) || !Array.isArray(body.comments)) return "failed";
  return body.comments.flatMap((c) => asComment(c) ?? []);
}
