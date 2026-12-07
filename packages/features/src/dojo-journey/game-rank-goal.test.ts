import { describe, expect, it } from "vitest";
import { DIFFICULTY_PRESETS } from "../game-preferences/difficulty-presets";
import type { GamePlaySettings } from "../game-record/types";
import {
  gameRankGoal,
  goalConditions,
  goalFix,
  goalSettingsMet,
} from "./game-rank-goal";
import { gameWinMeets, type GameWinRequirement } from "./game-win";

const DEFAULTS: GamePlaySettings = DIFFICULTY_PRESETS[2];
const FULL_SIGHT: GamePlaySettings = DIFFICULTY_PRESETS[1];
const KYU1: GameWinRequirement = { type: "game_publish_win", minCount: 1 };
const DAN1: GameWinRequirement = {
  type: "game_publish_win_hidden_board",
  minCount: 1,
  maxPeeks: 5,
};
const GUIDE_FEN = "8/8/8/8/8/5k2/8/4K2R w K - 0 1";

/** Whether a peekless win from the standard start under `settings` counts. */
function serverGrants(
  requirement: GameWinRequirement,
  settings: GamePlaySettings,
): boolean {
  return gameWinMeets(requirement, {
    playSettings: settings,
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
    expect(goalConditions(KYU1, DEFAULTS)).toEqual([
      { key: "constrained", met: true },
    ]);
    expect(goalFix(KYU1, DEFAULTS)).toBeUndefined();
  });

  it("fixes full sight with All White, which the server then grants", () => {
    expect(goalConditions(KYU1, FULL_SIGHT)[0]?.met).toBe(false);
    const fix = goalFix(KYU1, FULL_SIGHT);
    expect(fix).toEqual({ pieceColors: "white-only" });
    expect(serverGrants(KYU1, FULL_SIGHT)).toBe(false);
    expect(serverGrants(KYU1, { ...FULL_SIGHT, ...fix })).toBe(true);
  });
});

describe("goalConditions / goalFix for 1dan", () => {
  it("leaves the peek allowance to the game", () => {
    const conditions = goalConditions(DAN1, DEFAULTS);
    expect(conditions).toEqual([
      { key: "standardStart", met: true },
      { key: "boardHidden", met: true },
      { key: "peeks", met: undefined },
    ]);
    expect(goalFix(DAN1, DEFAULTS)).toBeUndefined();
  });

  it("fixes an always-visible board with peek on demand", () => {
    const fix = goalFix(DAN1, FULL_SIGHT);
    expect(fix).toEqual({ boardVisibility: "peek" });
    expect(serverGrants(DAN1, FULL_SIGHT)).toBe(false);
    expect(serverGrants(DAN1, { ...FULL_SIGHT, ...fix })).toBe(true);
  });

  it("offers no fix for an opening or PGN start", () => {
    const start = { setupPlies: 4 };
    expect(goalConditions(DAN1, DEFAULTS, start)[0]?.met).toBe(false);
    expect(goalFix(DAN1, FULL_SIGHT, start)).toBeUndefined();
  });

  it("offers no fix for a game from a guide's position", () => {
    const conditions = goalConditions(DAN1, FULL_SIGHT, {
      startingFen: GUIDE_FEN,
    });
    expect(conditions[0]).toEqual({ key: "standardStart", met: false });
    expect(
      goalFix(DAN1, FULL_SIGHT, { startingFen: GUIDE_FEN }),
    ).toBeUndefined();
  });
});

describe("goalSettingsMet", () => {
  it("is met by settings that hide something, for 1kyu", () => {
    expect(goalSettingsMet(KYU1, DEFAULTS)).toBe(true);
    expect(goalSettingsMet(KYU1, FULL_SIGHT)).toBe(false);
  });

  it("leaves 1dan's peeks to the game rather than counting them as unmet", () => {
    expect(goalSettingsMet(DAN1, DEFAULTS)).toBe(true);
  });

  it("is not met for 1dan by an always-visible board or a guide's position", () => {
    expect(goalSettingsMet(DAN1, FULL_SIGHT)).toBe(false);
    expect(goalSettingsMet(DAN1, DEFAULTS, { startingFen: GUIDE_FEN })).toBe(
      false,
    );
  });
});
