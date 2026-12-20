import type { MobileMemberProfileResponse } from "@blindfold-chess/features/mobile-api";
import {
  isRankSlug,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";

import { isRecord } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";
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
};

export function memberProfilePath(username: string): string {
  return `/members/${encodeURIComponent(username)}`;
}

const stringOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

/**
 * The profile in `body`, or `undefined` when it is not of the expected
 * shape. The id and the username must be strings; every other field that is
 * not a string reads as absent (an unknown rank too), so a server that sends
 * less draws a smaller profile rather than none.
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
  const result = await readMobileJson(memberProfilePath(username));
  if ("error" in result) {
    return result.status === 404 ? "notFound" : "failed";
  }
  return parseMemberProfile(result.body) ?? "failed";
}

/**
 * The flag emoji of an ISO 3166-1 alpha-2 code (its two regional indicator
 * letters), or `null` for anything else.
 */
export function countryFlag(code: string): string | null {
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return String.fromCodePoint(
    ...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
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
