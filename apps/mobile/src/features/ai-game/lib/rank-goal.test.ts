import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAME_PREFERENCES,
  DIFFICULTY_PRESETS,
  pickPerGamePreferences,
  type PerGamePreferences,
} from "@blindfold-chess/features/game-preferences";
import {
  gameWinMeets,
  type GameWinRequirement,
} from "@blindfold-chess/features/dojo-journey";

import { playSettingsOf } from "./rank-evidence";
import { gameRankGoal, goalConditions, goalFix } from "./rank-goal";

const DEFAULTS = pickPerGamePreferences(DEFAULT_GAME_PREFERENCES);
const FULL_SIGHT: PerGamePreferences = {
  ...DEFAULTS,
  ...DIFFICULTY_PRESETS[1],
};
const KYU1: GameWinRequirement = { type: "game_publish_win", minCount: 1 };
const DAN1: GameWinRequirement = {
  type: "game_publish_win_hidden_board",
  minCount: 1,
  maxPeeks: 5,
};
const GUIDE_FEN = "8/8/8/8/8/5k2/8/4K2R w K - 0 1";

/** Whether a peekless win from the standard start under `prefs` counts. */
function serverGrants(
  requirement: GameWinRequirement,
  prefs: PerGamePreferences,
): boolean {
  return gameWinMeets(requirement, {
    playSettings: playSettingsOf(prefs),
    playSettingsLog: null,
    operationTotals: { peeks: 0, movePeeks: 0, undos: 0, invalidMoves: 0 },
    startingFen: null,
    setupPlies: null,
  });
}

describe("gameRankGoal", () => {
  it("points every player below 1kyu at 1kyu", () => {
    expect(gameRankGoal(undefined)?.rank).toBe("1kyu");
    expect(gameRankGoal("3kyu")?.rank).toBe("1kyu");
    expect(gameRankGoal("2kyu")?.requirement.type).toBe("game_publish_win");
  });

  it("points a 1kyu at 1dan, and a 1dan at nothing", () => {
    expect(gameRankGoal("1kyu")?.rank).toBe("1dan");
    expect(gameRankGoal("1dan")).toBeUndefined();
  });
});

describe("goalConditions / goalFix for 1kyu", () => {
  it("counts the default settings, which peek on demand", () => {
    expect(goalConditions(KYU1, DEFAULTS, undefined)).toEqual([
      { key: "constrained", met: true },
    ]);
    expect(goalFix(KYU1, DEFAULTS, undefined)).toBeUndefined();
  });

  it("fixes full sight with All White, which the server then grants", () => {
    expect(goalConditions(KYU1, FULL_SIGHT, undefined)[0]?.met).toBe(false);
    const fix = goalFix(KYU1, FULL_SIGHT, undefined);
    expect(fix).toEqual({ pieceColors: "white-only" });
    expect(serverGrants(KYU1, FULL_SIGHT)).toBe(false);
    expect(serverGrants(KYU1, { ...FULL_SIGHT, ...fix })).toBe(true);
  });
});

describe("goalConditions / goalFix for 1dan", () => {
  it("leaves the peek allowance to the game", () => {
    const conditions = goalConditions(DAN1, DEFAULTS, undefined);
    expect(conditions).toEqual([
      { key: "standardStart", met: true },
      { key: "boardHidden", met: true },
      { key: "peeks", met: undefined },
    ]);
    expect(goalFix(DAN1, DEFAULTS, undefined)).toBeUndefined();
  });

  it("fixes an always-visible board with peek on demand", () => {
    const fix = goalFix(DAN1, FULL_SIGHT, undefined);
    expect(fix).toEqual({ boardVisibility: "peek" });
    expect(serverGrants(DAN1, FULL_SIGHT)).toBe(false);
    expect(serverGrants(DAN1, { ...FULL_SIGHT, ...fix })).toBe(true);
  });

  it("offers no fix for a game from a guide's position", () => {
    const conditions = goalConditions(DAN1, FULL_SIGHT, GUIDE_FEN);
    expect(conditions[0]).toEqual({ key: "standardStart", met: false });
    expect(goalFix(DAN1, FULL_SIGHT, GUIDE_FEN)).toBeUndefined();
  });
});
