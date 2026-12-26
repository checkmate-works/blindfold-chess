import { STARTING_FEN } from "@blindfold-chess/features/chess-core/fen";
import {
  emptyPositionDraftPayload,
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  type PositionDraftPayload,
} from "@blindfold-chess/features/position-draft";
import { describe, expect, it } from "vitest";

import type { ComposeState } from "./compose-session";
import {
  composeErrorKey,
  composePositionProblem,
  publishProblem,
} from "./compose-validation";
import additions from "./i18n-additions/T2.json";

const state = (
  payload: Partial<PositionDraftPayload> = {},
  rest: Partial<ComposeState> = {},
): ComposeState => ({
  payload: {
    ...emptyPositionDraftPayload(),
    fen: STARTING_FEN,
    solution: [{ san: "e4", note: "" }],
    title: "Open game",
    ...payload,
  },
  link: null,
  sync: "idle",
  errorCode: null,
  conflict: null,
  references: null,
  flipped: false,
  ...rest,
});

describe("composePositionProblem", () => {
  it("accepts a legal position the side to move can play from", () => {
    expect(composePositionProblem(STARTING_FEN)).toBeNull();
  });

  it("calls no FEN and a board without pieces empty", () => {
    expect(composePositionProblem("")).toBe("positionEmpty");
    expect(composePositionProblem("8/8/8/8/8/8/8/8 w - - 0 1")).toBe(
      "positionEmpty",
    );
  });

  it("refuses what is not a legal position", () => {
    expect(composePositionProblem("4k3/8/8/8/8/8/8/8 w - - 0 1")).toBe(
      "positionInvalid",
    );
    expect(composePositionProblem("not a fen")).toBe("positionInvalid");
  });

  it("refuses checkmate and stalemate, where no solution can be entered", () => {
    expect(composePositionProblem("R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1")).toBe(
      "positionNoMoves",
    );
    expect(composePositionProblem("7k/8/6Q1/8/8/8/8/K7 b - - 0 1")).toBe(
      "positionNoMoves",
    );
  });
});

describe("publishProblem", () => {
  it("lets a finished puzzle through", () => {
    expect(publishProblem(state())).toBeNull();
  });

  it("names the first problem in the order of the steps", () => {
    expect(publishProblem(state({ fen: "", solution: [], title: "" }))).toEqual(
      { field: "position", code: "positionEmpty" },
    );
    expect(publishProblem(state({ solution: [], title: "" }))).toEqual({
      field: "solution",
      code: "solutionRequired",
    });
    expect(
      publishProblem(
        state({ solution: [{ san: "Ke2", note: "" }], title: "" }),
      ),
    ).toEqual({ field: "solution", code: "solutionInvalid" });
    expect(publishProblem(state({ title: "  " }))).toEqual({
      field: "title",
      code: "titleRequired",
    });
  });

  it("holds the title and the description to their limits", () => {
    const title = "t".repeat(POSITION_TITLE_MAX_LENGTH);
    const description = "d".repeat(POSITION_DESCRIPTION_MAX_LENGTH);
    expect(publishProblem(state({ title, description }))).toBeNull();
    expect(publishProblem(state({ title: `${title}t` }))).toEqual({
      field: "title",
      code: "titleTooLong",
    });
    expect(publishProblem(state({ description: `${description}d` }))).toEqual({
      field: "description",
      code: "descriptionTooLong",
    });
  });

  it("stops a copy whose source is no longer available", () => {
    const references = {
      droppedThemeIds: [],
      droppedChunkIds: [],
      forkSource: "unavailable" as const,
    };
    expect(
      publishProblem(state({ forkedFromId: "p-1" }, { references })),
    ).toEqual({ field: null, code: "forkSourceUnavailable" });
  });

  it("stops while a conflict is not settled", () => {
    expect(publishProblem(state({}, { sync: "conflict" }))).toEqual({
      field: null,
      code: "draftConflict",
    });
  });
});

describe("composeErrorKey", () => {
  it("keeps the codes that have words of their own", () => {
    expect(composeErrorKey("titleRequired")).toBe(
      "puzzleCompose.errors.titleRequired",
    );
    expect(composeErrorKey("draftLimitReached")).toBe(
      "puzzleCompose.errors.draftLimitReached",
    );
  });

  it("reads the refusals over the terms and over the source as one each", () => {
    expect(composeErrorKey("moderation.termsAcceptanceRequired")).toBe(
      "puzzleCompose.errors.termsRequired",
    );
    expect(composeErrorKey("fork_source_forks_disabled")).toBe(
      "puzzleCompose.errors.forkSourceUnavailable",
    );
  });

  it("never lets an unknown answer of the server through", () => {
    expect(composeErrorKey("Title must be 255 characters or fewer")).toBe(
      "puzzleCompose.errors.generic",
    );
  });

  it("has words for every key it produces", () => {
    const words = Object.keys(additions).filter((key) =>
      key.startsWith("puzzleCompose.errors."),
    );
    for (const key of words) {
      const code = key.slice("puzzleCompose.errors.".length);
      if (code === "termsRequired" || code === "generic") continue;
      expect(composeErrorKey(code)).toBe(key);
    }
    expect(words).toContain("puzzleCompose.errors.termsRequired");
    expect(words).toContain("puzzleCompose.errors.generic");
  });
});
