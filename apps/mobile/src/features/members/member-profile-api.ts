import { countryCodeToFlag } from "@blindfold-chess/types";
import type {
  MobileFollowResult,
  MobileMemberProfileResponse,
} from "@blindfold-chess/features/mobile-api";
import {
  isRankSlug,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";

import { isRecord } from "../../auth/json-guards";
import {
  readMobileRecordOrNotFound,
  writeMobileRecord,
} from "../../auth/read-mobile-json";
import type { LoadResult } from "../../lib/use-fetched-record";

/**
 * Another member's profile as the app draws it: what
 * `GET /members/[username]` sends, rebuilt field by field so that nothing
 * the server may add later reaches the screen unchecked.
 */
export type MemberProfile = {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  flair: string | null;
  country: string | null;
  rankSlug: RankSlug | null;
  /** The viewer opened their own profile. */
  self: boolean;
  /**
   * The viewer follows this member (always `false` for `self`). `null` when
   * the server did not say, as one older than the follow routes does not:
   * the screen then draws no Follow button, since without the state it could
   * not tell which way a press should go, and that server has no route to
   * send it to.
   */
  following: boolean | null;
};

export function memberProfilePath(username: string): string {
  return `/members/${encodeURIComponent(username)}`;
}

export function memberFollowPath(username: string): string {
  return `${memberProfilePath(username)}/follow`;
}

const stringOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

/**
 * The profile in `body`, or `undefined` when it is not of the expected
 * shape. The id and the username must be strings; every other field that is
 * not a string reads as absent (an unknown rank too), so a server that sends
 * less draws a smaller profile rather than none. A `following` that is not a
 * boolean is `null`, not `false`: "unknown" must not be drawn as "not
 * followed".
 */
export function parseMemberProfile(body: unknown): MemberProfile | undefined {
  if (!isRecord(body) || typeof body.self !== "boolean") return undefined;
  const member = (body as Partial<MobileMemberProfileResponse>).member;
  if (!isRecord(member)) return undefined;
  const { userId, username } = member;
  if (typeof userId !== "string" || typeof username !== "string") {
    return undefined;
  }
  return {
    userId,
    username,
    displayName: stringOrNull(member.displayName),
    avatarUrl: stringOrNull(member.avatarUrl),
    bio: stringOrNull(member.bio),
    flair: stringOrNull(member.flair),
    country: stringOrNull(member.country),
    rankSlug: isRankSlug(member.rankSlug) ? member.rankSlug : null,
    self: body.self,
    following: typeof body.following === "boolean" ? body.following : null,
  };
}

/**
 * The profile of `username` for a signed-in member with a username; the
 * server refuses anyone else. Never rejects: a 404 (no member the viewer may
 * be shown, for whatever reason) is `"notFound"`, every other failure
 * (offline, signed out, a server older than the route, a body of the wrong
 * shape) `"failed"`.
 */
export async function fetchMemberProfile(
  username: string,
): Promise<LoadResult<MemberProfile>> {
  return readMobileRecordOrNotFound(
    parseMemberProfile,
    memberProfilePath(username),
  );
}

/**
 * Follows `username`, or stops following them; answers the state the server
 * now holds, or the code of what went wrong. Never rejects.
 *
 * Following and unfollowing are two idempotent requests (`POST` and `DELETE`
 * on the same path) rather than one toggle, because the request then says
 * which way it goes: sent twice (a retry after a lost answer), or sent when
 * the follow was already changed on another device, it still ends in the
 * state the player asked for, where a toggle would undo it. A 2xx answer
 * that does not confirm that state is a `serverError`.
 */
export async function setMemberFollow(
  username: string,
  follow: boolean,
): Promise<MobileFollowResult | { error: string }> {
  const result = await writeMobileRecord(memberFollowPath(username), {
    method: follow ? "POST" : "DELETE",
  });
  if ("error" in result) return result;
  return result.body.following === follow
    ? { following: follow }
    : { error: "serverError" };
}

const FOLLOW_ERRORS_WITH_WORDS = [
  "rateLimited",
  "offline",
  "notFound",
] as const;

export type MemberFollowErrorKey =
  `memberProfile.followErrors.${(typeof FOLLOW_ERRORS_WITH_WORDS)[number] | "generic"}`;

/**
 * The dictionary key of the words for a follow or unfollow that failed.
 *
 * Produces one of memberProfile.followErrors.rateLimited,
 * memberProfile.followErrors.offline, memberProfile.followErrors.notFound,
 * memberProfile.followErrors.generic.
 *
 * Words of its own rather than `moderation.errors.*`, whose `rateLimited`
 * speaks of the limit on reports. Every code without words (`banned`,
 * `profileRequired`, `cannotFollowSelf`, `signedOut`, `serverError`, …)
 * reads as `generic`: the screen opens only for a signed-in member with a
 * username and draws no button on their own profile.
 */
export function memberFollowErrorKey(code: string): MemberFollowErrorKey {
  const known = FOLLOW_ERRORS_WITH_WORDS.find((c) => c === code);
  return `memberProfile.followErrors.${known ?? "generic"}`;
}

/**
 * The flag emoji of an ISO 3166-1 alpha-2 code (its two regional indicator
 * letters), or `null` for anything else.
 */
export function countryFlag(code: string): string | null {
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return countryCodeToFlag(code);
}

/**
 * The country's name in `locale`, or the code itself where the runtime has
 * no `Intl.DisplayNames`.
 */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
