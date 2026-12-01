import type { ExpInfo } from "@blindfold-chess/features/exp";

import { readMobileJson } from "../../auth/read-mobile-json";
import type { RankEvidenceReport } from "./lib/rank-evidence";

/** A finished AI game as reported for its Exp grant. */
export type AiGameResultReport = {
  /** The saved game's UUID: the server grants once per id. */
  gameId: string;
  result: "win" | "loss" | "draw";
  skillLevel: number;
  /** The player's own moves, one per operation log. */
  playerMoveCount: number;
  /** Those of them made with a peek or a takeback. */
  aidedMoveCount: number;
  /**
   * What a win shows about the 1kyu / 1dan game requirements
   * (`buildRankEvidence`); left out for any other result and for a win
   * that cannot be graded.
   */
  rankEvidence?: RankEvidenceReport;
};

/** What the server answered for a reported game. */
export type AiGameResultGrant = {
  /** The Exp granted, or null when the answer carried none. */
  readonly exp: ExpInfo | null;
  /**
   * The rank slugs this game granted, lowest first; empty when it granted
   * none (and from a server that predates rank evidence, which sends no
   * list).
   */
  readonly grantedRanks: readonly string[];
};

function isExpInfo(value: unknown): value is ExpInfo {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.earnedExp === "number" &&
    typeof v.totalExp === "number" &&
    typeof v.level === "number"
  );
}

/**
 * Reads the answer to a game's report. Unreadable parts are left out rather
 * than failing the whole answer: the Exp and the ranks are shown apart, and
 * a strange rank list must not hide the Exp the game earned.
 */
export function parseAiGameResultGrant(body: unknown): AiGameResultGrant {
  const v = (typeof body === "object" && body !== null ? body : {}) as Record<
    string,
    unknown
  >;
  return {
    exp: isExpInfo(v.exp) ? v.exp : null,
    grantedRanks: Array.isArray(v.grantedRanks)
      ? v.grantedRanks.filter(
          (slug): slug is string => typeof slug === "string",
        )
      : [],
  };
}

/**
 * Reports a finished AI game for the signed-in player's Exp, as the web does
 * when a game ends, and — for a win sent with its `rankEvidence` — for the
 * 1kyu / 1dan game requirements, which the server grades and records with
 * the grant. The server computes the amount from the report and is
 * idempotent on the game's id, so sending a game twice returns the first
 * grant. Returns null when it could not be asked (signed out, offline, a
 * server error).
 */
export async function saveAiGameResult(
  report: AiGameResultReport,
): Promise<AiGameResultGrant | null> {
  const { skillLevel, ...rest } = report;
  const result = await readMobileJson("/games/results", {
    method: "POST",
    body: { ...rest, engine: { kind: "stockfish", skillLevel } },
  });
  if ("error" in result) return null;
  return parseAiGameResultGrant(result.body);
}
