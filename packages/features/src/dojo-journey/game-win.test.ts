import { describe, expect, it } from "vitest";

import { STARTING_FEN } from "../chess-core/fen-pure";
import { RANK_REQUIREMENTS } from "../dojo-ranks/ranks";
import type { GamePlaySettings } from "../game-record/types";
import {
  type GameWinEvidence,
  gameWinStepKey,
  gameWinStepKeys,
  parseGameWinEvidence,
} from "./game-win";
import { isGuideStepKey } from "./steps";
import { buildRankJourney } from "./journey";

const HIDDEN: GamePlaySettings = {
  boardVisibility: "never",
  showOwnPieces: true,
  showOpponentPieces: true,
  pieceShapeMode: "normal",
  pieceColors: "normal",
  pawnHideMode: "none",
};

const SIGHTED: GamePlaySettings = { ...HIDDEN, boardVisibility: "always" };

const TOTALS = { peeks: 0, movePeeks: 0, undos: 0, invalidMoves: 0 };

function evidence(overrides: Partial<GameWinEvidence> = {}): GameWinEvidence {
  return {
    playSettings: HIDDEN,
    playSettingsLog: null,
    operationTotals: TOTALS,
    startingFen: null,
    setupPlies: null,
    ...overrides,
  };
}

const KYU_KEY = gameWinStepKey({ type: "game_publish_win", minCount: 1 });
const DAN_KEY = gameWinStepKey(
  RANK_REQUIREMENTS["1dan"].find(
    (r) => r.type === "game_publish_win_hidden_board",
  ) as Parameters<typeof gameWinStepKey>[0],
);

describe("gameWinStepKey", () => {
  it("names each requirement apart, and a client cannot report either", () => {
    expect(KYU_KEY).not.toBe(DAN_KEY);
    expect(isGuideStepKey(KYU_KEY)).toBe(false);
    expect(isGuideStepKey(DAN_KEY)).toBe(false);
  });

  it("fits the database's step-key CHECK", () => {
    for (const key of [KYU_KEY, DAN_KEY]) {
      expect(key).toMatch(/^[a-z0-9][a-z0-9:_-]{0,63}$/);
    }
  });

  it("gives a different peek allowance a different key", () => {
    expect(
      gameWinStepKey({
        type: "game_publish_win_hidden_board",
        minCount: 1,
        maxPeeks: 5,
      }),
    ).not.toBe(
      gameWinStepKey({
        type: "game_publish_win_hidden_board",
        minCount: 1,
        maxPeeks: 3,
      }),
    );
  });
});

describe("gameWinStepKeys", () => {
  it("earns both keys for a hidden-board win from the start within the peek allowance", () => {
    expect(gameWinStepKeys(evidence()).sort()).toEqual(
      [KYU_KEY, DAN_KEY].sort(),
    );
  });

  it("earns nothing for a game played fully sighted", () => {
    expect(gameWinStepKeys(evidence({ playSettings: SIGHTED }))).toEqual([]);
  });

  it("earns only 1kyu's key when the board was revealed mid-game", () => {
    expect(
      gameWinStepKeys(
        evidence({
          playSettingsLog: [
            { atMoveIndex: 10, key: "boardVisibility", to: "always" },
          ],
        }),
      ),
    ).toEqual([KYU_KEY]);
  });

  it("earns only 1kyu's key past the peek allowance", () => {
    expect(
      gameWinStepKeys(
        evidence({ operationTotals: { ...TOTALS, peeks: 6, movePeeks: 6 } }),
      ),
    ).toEqual([KYU_KEY]);
  });

  it("earns only 1kyu's key from a custom position or a pre-played opening", () => {
    expect(
      gameWinStepKeys(evidence({ startingFen: "8/8/8/8/8/8/8/K6k w - - 0 1" })),
    ).toEqual([KYU_KEY]);
    expect(gameWinStepKeys(evidence({ setupPlies: 4 }))).toEqual([KYU_KEY]);
  });

  it("treats the standard FEN spelled out as the standard start", () => {
    expect(gameWinStepKeys(evidence({ startingFen: STARTING_FEN }))).toContain(
      DAN_KEY,
    );
  });
});

describe("parseGameWinEvidence", () => {
  const raw = {
    playSettings: HIDDEN,
    playSettingsLog: [
      { atMoveIndex: 3, key: "boardVisibility", to: "peek" },
      { atMoveIndex: 3, key: "peekMode", to: "hold" },
    ],
    operationTotals: TOTALS,
  };

  it("keeps the display settings changes and drops the rest", () => {
    expect(parseGameWinEvidence(raw, 40)).toEqual({
      playSettings: HIDDEN,
      playSettingsLog: [{ atMoveIndex: 3, key: "boardVisibility", to: "peek" }],
      operationTotals: TOTALS,
      startingFen: null,
      setupPlies: null,
    });
  });

  it("keeps a reveal that undo left anchored past the end of the game", () => {
    const parsed = parseGameWinEvidence(
      {
        ...raw,
        playSettingsLog: [
          { atMoveIndex: 30, key: "boardVisibility", to: "always" },
        ],
      },
      24,
    );
    expect(parsed?.playSettingsLog).toEqual([
      { atMoveIndex: 24, key: "boardVisibility", to: "always" },
    ]);
    expect(parsed && gameWinStepKeys(parsed)).toEqual([KYU_KEY]);
  });

  it("refuses a report without settings or peek totals", () => {
    expect(parseGameWinEvidence({ ...raw, playSettings: null }, 40)).toBeNull();
    expect(
      parseGameWinEvidence({ ...raw, operationTotals: undefined }, 40),
    ).toBeNull();
    expect(
      parseGameWinEvidence(
        { ...raw, operationTotals: { ...TOTALS, peeks: -1 } },
        40,
      ),
    ).toBeNull();
  });

  it("refuses a malformed start rather than reading it as the standard one", () => {
    expect(parseGameWinEvidence({ ...raw, startingFen: 42 }, 40)).toBeNull();
    expect(parseGameWinEvidence({ ...raw, setupPlies: -2 }, 40)).toBeNull();
    expect(parseGameWinEvidence({ ...raw, setupPlies: 1.5 }, 40)).toBeNull();
  });

  it("refuses something that is not a report", () => {
    expect(parseGameWinEvidence(null, 40)).toBeNull();
    expect(parseGameWinEvidence("win", 40)).toBeNull();
  });
});

describe("the journey reads a recorded win", () => {
  it("marks 1kyu's requirement done once its game key is completed", () => {
    const journey = buildRankJourney("1kyu", {
      highest: "2kyu",
      guidePageCounts: {},
      completedSteps: new Set([KYU_KEY]),
      attemptedChallenges: new Set(),
      bestScores: [],
    });
    const exam = journey.steps.filter((step) => step.stage === "exam");
    expect(exam.every((step) => step.done)).toBe(true);
  });

  it("does not mark 1dan's requirement done with 1kyu's key alone", () => {
    const journey = buildRankJourney("1dan", {
      highest: "1kyu",
      guidePageCounts: {},
      completedSteps: new Set([KYU_KEY]),
      attemptedChallenges: new Set(),
      bestScores: [],
    });
    const exam = journey.steps.filter((step) => step.stage === "exam");
    expect(exam.some((step) => step.done)).toBe(false);
  });
});
