import type { ExpInfo } from "./types";

/**
 * Runtime check that a value read off the wire is a complete {@link ExpInfo}.
 *
 * Every one of the five fields is checked, `progressPercent` included. The
 * clients used to keep their own checks, and they drifted: the AI-game
 * result's looked at `earnedExp`, `totalExp` and `level` only, so a value
 * that passed it was treated as an `ExpInfo` with `levelUp` and
 * `progressPercent` still `undefined`, and the level bar fed from it drew
 * from a missing number. One shared check keeps every reader of a grant
 * answer on the same definition of "an Exp answer".
 */
export function isExpInfo(value: unknown): value is ExpInfo {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.earnedExp === "number" &&
    typeof v.totalExp === "number" &&
    typeof v.level === "number" &&
    typeof v.levelUp === "boolean" &&
    typeof v.progressPercent === "number"
  );
}
