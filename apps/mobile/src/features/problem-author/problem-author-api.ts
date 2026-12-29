import type {
  MobileLeaderboardPlayer,
  MobileProblemKind,
} from "@blindfold-chess/features/mobile-api";

import { isNonNegativeInteger } from "@blindfold-chess/features/common";

import { isRecord, parseMobilePlayer } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";

/** The two kinds of problem that have an author line. */
export type AuthoredProblem = {
  kind: MobileProblemKind;
  id: string;
};

/**
 * Who wrote a problem, as this viewer may see them: another member
 * (`player`), the viewer (`self`), or no one the app may show (`player`
 * null and `self` false: a deleted account, a private profile, a suspended
 * author, or a member either side has blocked).
 */
export type ProblemAuthor = {
  player: MobileLeaderboardPlayer | null;
  self: boolean;
  /**
   * The pattern suggestions on the problem that wait for an answer, as far
   * as they concern the viewer: for its author, those of other members the
   * author is shown; for anyone else, their own (none or one). None when
   * the server is older than the suggestions and sends no count.
   */
  pendingEditRequests: number;
};

export function problemAuthorPath(problem: AuthoredProblem): string {
  const id = encodeURIComponent(problem.id);
  return problem.kind === "puzzle"
    ? `/puzzles/${id}/author`
    : `/position-memory/${id}/author`;
}

/**
 * The author in `body`, or `undefined` when it is not of the expected shape.
 */
export function parseProblemAuthor(body: unknown): ProblemAuthor | undefined {
  if (!isRecord(body) || typeof body.self !== "boolean") return undefined;
  const { author, self } = body;
  const pendingEditRequests = isNonNegativeInteger(body.pendingEditRequests)
    ? body.pendingEditRequests
    : 0;
  if (author === null) return { player: null, self, pendingEditRequests };
  const player = parseMobilePlayer(author);
  return player && { player, self, pendingEditRequests };
}

/**
 * The author of a problem (`GET /puzzles/[id]/author`,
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
