import type { RoutePlannerPieceType } from "./types";

/**
 * The pieces a route planner challenge can be played with, by the name the
 * challenge screen puts in its `piece` parameter and the leaderboard is keyed
 * by. Rook and queen exist in free practice only.
 */
export const ROUTE_PLANNER_CHALLENGE_PIECES = {
  knight: "n",
  bishop: "b",
} as const satisfies Record<string, RoutePlannerPieceType>;

export type RoutePlannerChallengePiece =
  keyof typeof ROUTE_PLANNER_CHALLENGE_PIECES;
