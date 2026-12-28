import { STARTING_FEN } from "@blindfold-chess/features/chess-core/fen";
import {
  emptyPositionDraftPayload,
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  type PositionDraftPayload,
} from "@blindfold-chess/features/position-draft";
import { describe, expect, it } from "vitest";

import en from "../../i18n/resources/en.json";
import type { ComposeState } from "./compose-session";
import {
  composeErrorKey,
  publishedProblemError,
  composePositionProblem,
  publishProblem,
} from "./compose-validation";

const state = (
  payload: Partial<PositionDraftPayload> = {},
  rest: Partial<ComposeState> = {},
): ComposeState => ({
  kind: "puzzle",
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
  target: null,
  ...rest,
});

const CHECKMATE = "R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1";
const STALEMATE = "7k/8/6Q1/8/8/8/8/K7 b - - 0 1";

describe.each(["puzzle", "memory"] as const)(
  "composePositionProblem of a %s",
  (kind) => {
    it("accepts a legal position the side to move can play from", () => {
      expect(composePositionProblem(kind, STARTING_FEN)).toBeNull();
    });

    it("calls no FEN and a board without pieces empty", () => {
      expect(composePositionProblem(kind, "")).toBe("positionEmpty");
      expect(composePositionProblem(kind, "8/8/8/8/8/8/8/8 w - - 0 1")).toBe(
        "positionEmpty",
      );
    });

    it("refuses what is not a legal position", () => {
      expect(composePositionProblem(kind, "4k3/8/8/8/8/8/8/8 w - - 0 1")).toBe(
        "positionInvalid",
      );
      expect(composePositionProblem(kind, "not a fen")).toBe("positionInvalid");
    });
  },
);

describe("composePositionProblem of checkmate and stalemate", () => {
  it("refuses them for a puzzle, which could be given no solution", () => {
    expect(composePositionProblem("puzzle", CHECKMATE)).toBe("positionNoMoves");
    expect(composePositionProblem("puzzle", STALEMATE)).toBe("positionNoMoves");
  });

  it("accepts them as positions to remember, as the server does", () => {
    expect(composePositionProblem("memory", CHECKMATE)).toBeNull();
    expect(composePositionProblem("memory", STALEMATE)).toBeNull();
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

  it("asks no solution of a position-memory problem, and the rest alike", () => {
    const memory = { kind: "memory" } as const;
    expect(publishProblem(state({ solution: [] }, memory))).toBeNull();
    expect(publishProblem(state({ fen: "", solution: [] }, memory))).toEqual({
      field: "position",
      code: "positionEmpty",
    });
    expect(publishProblem(state({ title: "", solution: [] }, memory))).toEqual({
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
      "positionCompose.errors.titleRequired",
    );
    expect(composeErrorKey("draftLimitReached")).toBe(
      "positionCompose.errors.draftLimitReached",
    );
  });

  it("reads the refusals over the terms and over the source as one each", () => {
    expect(composeErrorKey("moderation.termsAcceptanceRequired")).toBe(
      "positionCompose.errors.termsRequired",
    );
    expect(composeErrorKey("fork_source_forks_disabled")).toBe(
      "positionCompose.errors.forkSourceUnavailable",
    );
  });

  it("never lets an unknown answer of the server through", () => {
    expect(composeErrorKey("Title must be 255 characters or fewer")).toBe(
      "positionCompose.errors.generic",
    );
  });

  it.each([
    "positionEmpty",
    "positionInvalid",
    "positionNoMoves",
    "solutionRequired",
    "solutionInvalid",
    "titleRequired",
    "titleTooLong",
    "descriptionTooLong",
    "forkSourceUnavailable",
    "draftConflict",
    "draftLimitReached",
    "draftNewerVersion",
    "draftTagsChanged",
    "draftUnreadable",
    "profileRequired",
    "rateLimited",
    "signedOut",
    "offline",
    "notFound",
    "problemNotFound",
    "termsAcceptanceRequired",
    "an unknown code",
  ])("has words for the key it produces from %s", (code) => {
    const word = composeErrorKey(code).slice("positionCompose.errors.".length);
    expect(en.positionCompose.errors).toHaveProperty(word, expect.any(String));
  });

  it("produces every key the dictionary has words for", () => {
    const words = Object.keys(en.positionCompose.errors);
    for (const code of words) {
      // These two are reached from other codes, never from their own name.
      if (code === "termsRequired" || code === "generic") continue;
      expect(composeErrorKey(code)).toBe(`positionCompose.errors.${code}`);
    }
    expect(words).toContain("termsRequired");
    expect(words).toContain("generic");
  });
});

describe("publishedProblemError", () => {
  it("speaks of the problem, not of a draft, when it is gone", () => {
    expect(composeErrorKey(publishedProblemError("notFound"))).toBe(
      "positionCompose.errors.problemNotFound",
    );
  });

  it("leaves every other error as it is", () => {
    expect(publishedProblemError("offline")).toBe("offline");
  });
});
