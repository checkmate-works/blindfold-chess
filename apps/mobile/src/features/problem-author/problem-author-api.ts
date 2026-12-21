import type { MobileLeaderboardPlayer } from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";

/** The two kinds of featured problem that have an author line. */
export type AuthoredProblem = {
  kind: "puzzle" | "memoryPosition";
  id: string;
};

/**
 * Who wrote a featured problem, as this viewer may see them: another member
 * (`player`), the viewer (`self`), or no one the app may show (`player`
 * null and `self` false: a deleted account, a private profile, a suspended
 * author, or a member either side has blocked).
 */
export type ProblemAuthor = {
  player: MobileLeaderboardPlayer | null;
  self: boolean;
};

export function problemAuthorPath(problem: AuthoredProblem): string {
  const id = encodeURIComponent(problem.id);
  return problem.kind === "puzzle"
    ? `/puzzles/${id}/author`
    : `/position-memory/${id}/author`;
}

/**
 * The author in `body`, or `undefined` when it is not of the expected shape.
 *
 * The member is rebuilt from the fields the app draws (the id, the two
 * names, the avatar), as a leaderboard row's is: a field the server may add
 * later is not carried over, so nothing of another member reaches a
 * component but what passed a check when it was written. Anything but a
 * string for `avatarUrl` reads as no avatar, and the line then draws the
 * placeholder beside the right name.
 */
export function parseProblemAuthor(body: unknown): ProblemAuthor | undefined {
  if (!isRecord(body) || typeof body.self !== "boolean") return undefined;
  const { author, self } = body;
  if (author === null) return { player: null, self };
  if (!isRecord(author)) return undefined;
  const { userId, username, displayName } = author;
  if (
    typeof userId !== "string" ||
    typeof username !== "string" ||
    (displayName !== null && typeof displayName !== "string")
  ) {
    return undefined;
  }
  const avatarUrl =
    typeof author.avatarUrl === "string" ? author.avatarUrl : null;
  return { player: { userId, username, displayName, avatarUrl }, self };
}

/**
 * The author of a featured problem (`GET /puzzles/[id]/author`,
 * `GET /position-memory/[id]/author`), for a signed-in member with a
 * username; the server refuses anyone else, who could neither report nor
 * block the member it names.
 *
 * Never rejects. Every failure (signed out, no username, suspended,
 * offline, a server older than the route, a body of the wrong shape) is
 * `null`: the page then shows the problem with no author, which is how it
 * looked before authors were shown and needs no words of its own.
 */
export async function fetchProblemAuthor(
  problem: AuthoredProblem,
): Promise<ProblemAuthor | null> {
  const result = await readMobileJson(problemAuthorPath(problem));
  if ("error" in result) return null;
  return parseProblemAuthor(result.body) ?? null;
}
