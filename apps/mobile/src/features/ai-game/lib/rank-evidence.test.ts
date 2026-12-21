import { describe, expect, it } from "vitest";
import { DEFAULT_GAME_PREFERENCES } from "@blindfold-chess/features/game-preferences";
import {
  gameWinQualification,
  gameWinStepKeys,
  parseGameWinEvidence,
} from "@blindfold-chess/features/dojo-journey";
import type { GamePlaySettings } from "@blindfold-chess/features/game-record";

import {
  buildRankEvidence,
  playSettingsChanges,
  playSettingsOf,
} from "./rank-evidence";

const HIDDEN: GamePlaySettings = {
  boardVisibility: "peek",
  showOwnPieces: true,
  showOpponentPieces: true,
  pieceShapeMode: "normal",
  pieceColors: "normal",
  pawnHideMode: "none",
};
const TOTALS = { peeks: 2, movePeeks: 0, undos: 0, invalidMoves: 1 };

/** What the server would record for `evidence`, through its own parser. */
const graded = (evidence: ReturnType<typeof buildRankEvidence>) => {
  const parsed = parseGameWinEvidence(
    JSON.parse(JSON.stringify(evidence)),
    evidence!.moveCount,
  );
  return parsed ? gameWinStepKeys(parsed) : null;
};

describe("playSettingsOf", () => {
  it("keeps only the display settings a game is graded on", () => {
    const settings = playSettingsOf({
      ...DEFAULT_GAME_PREFERENCES,
      boardVisibility: "never",
    });
    expect(Object.keys(settings).sort()).toEqual(
      [
        "boardVisibility",
        "pawnHideMode",
        "pieceColors",
        "pieceShapeMode",
        "showOpponentPieces",
        "showOwnPieces",
      ].sort(),
    );
    expect(settings.boardVisibility).toBe("never");
  });
});

describe("playSettingsChanges", () => {
  it("logs one entry per display setting changed, at the moves played", () => {
    expect(
      playSettingsChanges(
        HIDDEN,
        { ...HIDDEN, boardVisibility: "always", pawnHideMode: "own" },
        12,
      ),
    ).toEqual([
      { atMoveIndex: 12, key: "boardVisibility", to: "always" },
      { atMoveIndex: 12, key: "pawnHideMode", to: "own" },
    ]);
  });

  it("logs nothing for an edit that changes no display setting", () => {
    expect(playSettingsChanges(HIDDEN, { ...HIDDEN }, 3)).toEqual([]);
  });
});

describe("buildRankEvidence", () => {
  const win = {
    result: "win" as const,
    moveCount: 40,
    playSettings: HIDDEN,
    playSettingsLog: [],
    operationTotals: TOTALS,
    startingFen: undefined,
    setupPlies: undefined,
  };

  it("reports a win with what the server grades", () => {
    expect(buildRankEvidence(win)).toEqual({
      moveCount: 40,
      playSettings: HIDDEN,
      playSettingsLog: [],
      operationTotals: TOTALS,
      startingFen: null,
      setupPlies: null,
    });
  });

  it("earns both game requirements for a hidden-board win from the start", () => {
    expect(graded(buildRankEvidence(win))?.sort()).toEqual(
      ["game:hidden_board_win:5", "game:win"].sort(),
    );
  });

  it("reports nothing for a loss or a draw", () => {
    expect(buildRankEvidence({ ...win, result: "loss" })).toBeUndefined();
    expect(buildRankEvidence({ ...win, result: "draw" })).toBeUndefined();
  });

  it("reports nothing for a game saved before the record was kept", () => {
    expect(
      buildRankEvidence({ ...win, playSettings: undefined }),
    ).toBeUndefined();
    expect(
      buildRankEvidence({ ...win, operationTotals: undefined }),
    ).toBeUndefined();
  });

  it("reports a guide's starting position, which keeps it from 1dan", () => {
    const evidence = buildRankEvidence({
      ...win,
      startingFen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1",
    });
    expect(evidence?.startingFen).toBe("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1");
    expect(graded(evidence)).toEqual(["game:win"]);
  });

  it("reports the moves set up before the game, which keep it from 1dan", () => {
    const evidence = buildRankEvidence({ ...win, setupPlies: 6 });
    expect(evidence?.setupPlies).toBe(6);
    // The whole game's length, set-up moves included, as the log counts.
    expect(evidence?.moveCount).toBe(40);
    expect(graded(evidence)).toEqual(["game:win"]);
  });

  it("keeps a reveal that an undo carried past the game's end", () => {
    const evidence = buildRankEvidence({
      ...win,
      moveCount: 20,
      playSettingsLog: [
        { atMoveIndex: 30, key: "boardVisibility", to: "always" },
      ],
    });
    expect(evidence?.playSettingsLog).toEqual([
      { atMoveIndex: 20, key: "boardVisibility", to: "always" },
    ]);
    // The board was shown during the game, so 1dan is not met.
    expect(graded(evidence)).toEqual(["game:win"]);
  });

  it("loses 1dan to more peeks than allowed, counted from the totals", () => {
    expect(
      graded(
        buildRankEvidence({ ...win, operationTotals: { ...TOTALS, peeks: 6 } }),
      ),
    ).toEqual(["game:win"]);
  });
});

describe("the signed-out pitch over the same evidence", () => {
  const win = {
    result: "win" as const,
    moveCount: 40,
    playSettings: HIDDEN,
    playSettingsLog: [],
    operationTotals: TOTALS,
    startingFen: undefined,
    setupPlies: undefined,
  };
  const pitched = (evidence: ReturnType<typeof buildRankEvidence>) =>
    gameWinQualification({ ...evidence!, operationLogs: null });

  // The finish sheet names the rank a guest's win would have earned; it
  // must be the one the server would grant for the same report.
  it.each([
    {
      label: "a hidden-board win",
      input: win,
      rank: "1dan",
      keys: ["game:hidden_board_win:5", "game:win"],
    },
    {
      label: "a reveal an undo carried past the end",
      input: {
        ...win,
        moveCount: 20,
        playSettingsLog: [
          {
            atMoveIndex: 30,
            key: "boardVisibility" as const,
            to: "always" as const,
          },
        ],
      },
      rank: "1kyu",
      keys: ["game:win"],
    },
    {
      label: "too many peeks",
      input: { ...win, operationTotals: { ...TOTALS, peeks: 6 } },
      rank: "1kyu",
      keys: ["game:win"],
    },
    {
      label: "a sighted win",
      input: {
        ...win,
        playSettings: { ...HIDDEN, boardVisibility: "always" as const },
      },
      rank: null,
      keys: [],
    },
  ])("agrees with the server for $label", ({ input, rank, keys }) => {
    const evidence = buildRankEvidence(input);
    expect(pitched(evidence)).toBe(rank);
    expect(graded(evidence)?.sort()).toEqual([...keys].sort());
  });
});
