import { describe, expect, it, vi } from "vitest";

// Whether a game can be published is `canPublishGame`'s, read for real; the
// module it lives in also holds the API calls, whose platform and backend
// imports cannot load under the test runner.
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));

import type { RankSlug } from "@blindfold-chess/features/dojo-ranks";
import type { GamePlaySettings } from "@blindfold-chess/features/game-record";

import type { SavedGame } from "./game-history";
import {
  bestPublishableGame,
  promotionTarget,
  publishNudgeOf,
  publishQualificationOf,
} from "./publish-nudge";

const SIGHTED: GamePlaySettings = {
  boardVisibility: "always",
  showOwnPieces: true,
  showOpponentPieces: true,
  pieceShapeMode: "normal",
  pieceColors: "normal",
  pawnHideMode: "none",
};
/** Any constraint at all: meets 1kyu's bar, not 1dan's. */
const CONSTRAINED: GamePlaySettings = { ...SIGHTED, pawnHideMode: "all" };
/** The board hidden throughout with no peeks: meets 1dan's bar. */
const HIDDEN: GamePlaySettings = { ...SIGHTED, boardVisibility: "never" };

const NO_AID = { peeks: 0, movePeeks: 0, undos: 0, invalidMoves: 0 };

const game = (
  id: string,
  playSettings: GamePlaySettings | undefined,
  overrides: Partial<SavedGame> = {},
): SavedGame => ({
  id,
  finishedAt: "2026-01-01T00:00:00.000Z",
  playerColor: "white",
  skillLevel: 5,
  result: "win",
  moves: ["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"],
  playSettings,
  playSettingsLog: [],
  operationLogs: [],
  operationTotals: NO_AID,
  ...overrides,
});

describe("publishQualificationOf", () => {
  it("grades a win by the rank requirement it meets", () => {
    expect(publishQualificationOf(game("a", HIDDEN))).toBe("1dan");
    expect(publishQualificationOf(game("a", CONSTRAINED))).toBe("1kyu");
    expect(publishQualificationOf(game("a", SIGHTED))).toBeNull();
  });

  it("counts nothing for a game saved before its settings were kept", () => {
    expect(publishQualificationOf(game("a", undefined))).toBeNull();
  });

  it("counts only a win", () => {
    expect(
      publishQualificationOf(game("a", HIDDEN, { result: "loss" })),
    ).toBeNull();
    expect(
      publishQualificationOf(game("a", HIDDEN, { result: "draw" })),
    ).toBeNull();
  });

  it("leaves out a game in progress and one already published", () => {
    const { result: _result, ...unfinished } = game("a", HIDDEN);
    expect(publishQualificationOf(unfinished)).toBeNull();
    expect(
      publishQualificationOf(game("a", HIDDEN, { sharedGameId: "shared-1" })),
    ).toBeNull();
  });

  it("refuses 1dan to a game that did not start from the standard position", () => {
    expect(
      publishQualificationOf(
        game("a", HIDDEN, { startingFen: "7k/5Q2/6K1/8/8/8/8/8 w - - 0 1" }),
      ),
    ).toBe("1kyu");
  });

  it("refuses 1dan to a game started from moves set up before it", () => {
    expect(publishQualificationOf(game("a", HIDDEN, { setupPlies: 2 }))).toBe(
      "1kyu",
    );
  });
});

describe("bestPublishableGame", () => {
  it("prefers a 1dan game to a 1kyu game played more recently", () => {
    expect(
      bestPublishableGame([game("kyu", CONSTRAINED), game("dan", HIDDEN)]),
    ).toEqual({ gameId: "dan", qualification: "1dan" });
  });

  it("takes the most recently played among games of the same grade", () => {
    expect(
      bestPublishableGame([
        game("sighted", SIGHTED),
        game("newer", CONSTRAINED),
        game("older", CONSTRAINED),
      ]),
    ).toEqual({ gameId: "newer", qualification: "1kyu" });
  });

  it("is null when no game would count", () => {
    expect(bestPublishableGame([game("a", SIGHTED)])).toBeNull();
    expect(bestPublishableGame([])).toBeNull();
  });
});

describe("promotionTarget", () => {
  it("promises the rank the game meets while the player lacks it", () => {
    expect(promotionTarget("1dan", undefined)).toBe("1dan");
    expect(promotionTarget("1dan", "1kyu")).toBe("1dan");
    expect(promotionTarget("1kyu", "3kyu")).toBe("1kyu");
  });

  it("never promises a rank already held", () => {
    expect(promotionTarget("1kyu", "1kyu")).toBeNull();
    expect(promotionTarget("1kyu", "1dan")).toBeNull();
    expect(promotionTarget("1dan", "1dan")).toBeNull();
  });
});

describe("publishNudgeOf", () => {
  const member = (highest: RankSlug | undefined) => ({ highest });

  it("names the best game and the rank it would grant", () => {
    expect(
      publishNudgeOf(
        [game("a", CONSTRAINED), game("b", HIDDEN)],
        member("2kyu"),
      ),
    ).toEqual({ gameId: "b", rank: "1dan" });
  });

  it("says nothing without a member to promote, or before the rank is known", () => {
    expect(publishNudgeOf([game("b", HIDDEN)], null)).toBeNull();
  });

  it("says nothing to a black belt", () => {
    expect(
      publishNudgeOf(
        [game("a", CONSTRAINED), game("b", HIDDEN)],
        member("1dan"),
      ),
    ).toBeNull();
  });

  it("says nothing to a 1kyu holder whose best game meets only 1kyu", () => {
    expect(publishNudgeOf([game("a", CONSTRAINED)], member("1kyu"))).toBeNull();
  });
});
