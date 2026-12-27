import type { GamePlaySettings } from "@blindfold-chess/features/game-record";
import { describe, expect, it } from "vitest";

import {
  hidPiecesAtAnyPoint,
  playedSettingsAt,
  settingChangePoints,
  settingLines,
} from "./review-settings";

const BLIND: GamePlaySettings = {
  boardVisibility: "never",
  showOwnPieces: true,
  showOpponentPieces: true,
  pieceShapeMode: "normal",
  pieceColors: "normal",
  pawnHideMode: "none",
};

describe("settingLines", () => {
  it("names each setting and its value in the settings screen's words", () => {
    expect(settingLines(BLIND)).toEqual([
      {
        id: "boardVisibility",
        labelKey: "settings.board.boardVisibility",
        valueKey: "settings.board.boardVisibilities.never",
      },
      {
        id: "pieceVisibility",
        labelKey: "settings.board.pieceVisibility",
        valueKey: "settings.board.pieceVisibilityModes.all",
      },
      {
        id: "pieceShapeMode",
        labelKey: "settings.board.showAsStones",
        valueKey: "settings.board.pieceShapeModes.normal",
      },
      {
        id: "pieceColors",
        labelKey: "settings.board.pieceColor",
        valueKey: "settings.board.pieceColorModes.normal",
      },
      {
        id: "pawnHideMode",
        labelKey: "settings.board.hidePawns",
        valueKey: "settings.board.pawnHideModes.none",
      },
    ]);
  });

  it("reads the two piece flags as one choice", () => {
    const pieces = (showOwnPieces: boolean, showOpponentPieces: boolean) =>
      settingLines({ ...BLIND, showOwnPieces, showOpponentPieces })[1].valueKey;
    expect(pieces(true, false)).toBe("settings.board.pieceVisibilityModes.own");
    expect(pieces(false, true)).toBe(
      "settings.board.pieceVisibilityModes.opponent",
    );
    expect(pieces(false, false)).toBe("gameHistory.review.settings.noPieces");
  });
});

describe("settingChangePoints", () => {
  it("is empty without changes", () => {
    expect(settingChangePoints(BLIND, undefined, undefined)).toEqual([]);
    expect(settingChangePoints(BLIND, [], undefined)).toEqual([]);
  });

  it("lists each change under the move it came after", () => {
    expect(
      settingChangePoints(
        BLIND,
        [
          { atMoveIndex: 0, key: "pawnHideMode", to: "all" },
          { atMoveIndex: 5, key: "boardVisibility", to: "peek" },
        ],
        undefined,
      ),
    ).toEqual([
      {
        atMoveIndex: 0,
        moveLabel: null,
        changes: [
          {
            id: "pawnHideMode",
            labelKey: "settings.board.hidePawns",
            fromKey: "settings.board.pawnHideModes.none",
            toKey: "settings.board.pawnHideModes.all",
          },
        ],
      },
      {
        atMoveIndex: 5,
        moveLabel: "3.",
        changes: [
          {
            id: "boardVisibility",
            labelKey: "settings.board.boardVisibility",
            fromKey: "settings.board.boardVisibilities.never",
            toKey: "settings.board.boardVisibilities.peek",
          },
        ],
      },
    ]);
  });

  it("reads both piece flags changed at once as one change", () => {
    const [point] = settingChangePoints(
      BLIND,
      [
        { atMoveIndex: 4, key: "showOwnPieces", to: true },
        { atMoveIndex: 4, key: "showOpponentPieces", to: false },
      ],
      undefined,
    );
    expect(point.moveLabel).toBe("2...");
    expect(point.changes).toEqual([
      {
        id: "pieceVisibility",
        labelKey: "settings.board.pieceVisibility",
        fromKey: "settings.board.pieceVisibilityModes.all",
        toKey: "settings.board.pieceVisibilityModes.own",
      },
    ]);
  });

  it("drops a change to the value already in force", () => {
    expect(
      settingChangePoints(
        BLIND,
        [{ atMoveIndex: 3, key: "boardVisibility", to: "never" }],
        undefined,
      ),
    ).toEqual([]);
  });

  it("numbers the moves from a custom start", () => {
    const [point] = settingChangePoints(
      BLIND,
      [{ atMoveIndex: 1, key: "boardVisibility", to: "always" }],
      "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30",
    );
    expect(point.moveLabel).toBe("30...");
  });
});

describe("the settings a reviewed game was played under", () => {
  const SIGHTED: GamePlaySettings = { ...BLIND, boardVisibility: "always" };
  const moves = ["e4", "e5"];

  it("follow a mid-game change from the ply it was made at", () => {
    const game = {
      playSettings: BLIND,
      playSettingsLog: [
        { atMoveIndex: 4, key: "boardVisibility", to: "always" } as const,
      ],
    };
    expect(playedSettingsAt(game, 3)).toEqual(BLIND);
    expect(playedSettingsAt(game, 4)).toEqual(SIGHTED);
  });

  it("hid pieces when they did so at the start or only from a later move", () => {
    expect(hidPiecesAtAnyPoint({ moves, playSettings: BLIND })).toBe(true);
    expect(
      hidPiecesAtAnyPoint({
        moves,
        playSettings: SIGHTED,
        playSettingsLog: [{ atMoveIndex: 2, key: "pawnHideMode", to: "all" }],
      }),
    ).toBe(true);
  });

  it("hid nothing when they did so only at a move taken back since", () => {
    expect(
      hidPiecesAtAnyPoint({
        moves,
        playSettings: SIGHTED,
        playSettingsLog: [{ atMoveIndex: 3, key: "pawnHideMode", to: "all" }],
      }),
    ).toBe(false);
  });

  it("hid nothing on a sighted game or one without a record", () => {
    expect(hidPiecesAtAnyPoint({ moves, playSettings: SIGHTED })).toBe(false);
    expect(hidPiecesAtAnyPoint({ moves })).toBe(false);
    expect(playedSettingsAt({}, 0)).toBeUndefined();
  });
});
