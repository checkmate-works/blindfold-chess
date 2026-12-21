import { beforeEach, describe, expect, it, vi } from "vitest";

import { SHARED_GAME_TITLE_MAX_LENGTH } from "@blindfold-chess/features/mobile-api";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: what the screens see of a refusal is the code
// it reads out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  loadSavedGame,
  markGamePublished,
  saveGame,
  type SavedGame,
} from "../game-history/game-history";
import {
  acceptTerms,
  canPublishGame,
  publishErrorKey,
  publishGame,
  publishRequestOf,
  readSharedGameText,
  sharedGameTextProblem,
  updateSharedGame,
  withdrawSharedGame,
} from "./publish-api";

const api = vi.mocked(callMobileApi);

beforeEach(() => {
  api.mockReset();
});

const game = (patch: Partial<SavedGame> = {}): SavedGame => ({
  id: "local-1",
  finishedAt: "2026-12-01T00:00:00.000Z",
  playerColor: "black",
  skillLevel: 7,
  result: "win",
  moves: ["e4", "e5"],
  ...patch,
});

const text = { title: "  My game  ", description: "" };

describe("which games may be published", () => {
  it("offers a finished game with moves that is not yet published", () => {
    expect(canPublishGame(game())).toBe(true);
  });

  it("does not offer a game in progress, an empty one or a published one", () => {
    expect(canPublishGame(game({ result: undefined }))).toBe(false);
    expect(canPublishGame(game({ moves: [] }))).toBe(false);
    expect(canPublishGame(game({ sharedGameId: "s1" }))).toBe(false);
  });

  it("does not offer a game whose only moves were set up before it began", () => {
    expect(canPublishGame(game({ setupPlies: 2 }))).toBe(false);
    expect(
      canPublishGame(game({ moves: ["e4", "e5", "Nf3"], setupPlies: 2 })),
    ).toBe(true);
  });
});

describe("sharedGameTextProblem", () => {
  it("asks for a title and holds both fields to the server's limits", () => {
    expect(sharedGameTextProblem({ title: "  ", description: "" })).toBe(
      "titleRequired",
    );
    expect(
      sharedGameTextProblem({
        title: "x".repeat(SHARED_GAME_TITLE_MAX_LENGTH + 1),
        description: "",
      }),
    ).toBe("titleTooLong");
    expect(
      sharedGameTextProblem({ title: "ok", description: "x".repeat(2001) }),
    ).toBe("descriptionTooLong");
    expect(
      sharedGameTextProblem({
        title: ` ${"x".repeat(SHARED_GAME_TITLE_MAX_LENGTH)} `,
        description: "",
      }),
    ).toBeNull();
  });
});

describe("publishRequestOf", () => {
  it("sends the game's records as kept, with a trimmed title", () => {
    const operationTotals = { peeks: 0, undos: 0, invalidMoves: 0 };
    const request = publishRequestOf(
      game({
        startingFen: "8/8/8/8/8/8/8/K6k w - - 0 1",
        operationLogs: [],
        operationTotals: operationTotals as never,
        playSettings: { a: 1 } as never,
        playSettingsLog: [{ b: 2 }] as never,
      }),
      { title: " T ", description: " D " },
    );
    expect(request).toEqual({
      title: "T",
      description: "D",
      moves: ["e4", "e5"],
      startingFen: "8/8/8/8/8/8/8/K6k w - - 0 1",
      playerColor: "black",
      result: "win",
      engine: { kind: "stockfish", skillLevel: 7 },
      operationLogs: [],
      operationTotals,
      playSettings: { a: 1 },
      playSettingsLog: [{ b: 2 }],
    });
  });

  it("leaves out an empty description and records the game lacks", () => {
    expect(publishRequestOf(game(), text)).toEqual({
      title: "My game",
      moves: ["e4", "e5"],
      playerColor: "black",
      result: "win",
      engine: { kind: "stockfish", skillLevel: 7 },
    });
  });

  it("is null for a game in progress", () => {
    expect(publishRequestOf(game({ result: undefined }), text)).toBeNull();
  });

  it("sends the moves set up before the game, and is null when none was played after them", () => {
    expect(
      publishRequestOf(
        game({ moves: ["e4", "e5", "Nf3"], setupPlies: 2 }),
        text,
      ),
    ).toMatchObject({ moves: ["e4", "e5", "Nf3"], setupPlies: 2 });
    expect(publishRequestOf(game({ setupPlies: 2 }), text)).toBeNull();
  });
});

describe("publishGame", () => {
  it("answers the shared id and the ranks granted", async () => {
    api.mockResolvedValue(json({ id: "s1", grantedRanks: ["1kyu", 3] }, 201));
    await expect(publishGame(game(), text)).resolves.toEqual({
      id: "s1",
      grantedRanks: ["1kyu"],
    });
    expect(api).toHaveBeenCalledWith(
      "/games/shared",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("passes the server's refusal through as its code", async () => {
    api.mockResolvedValue(
      json({ error: "moderation.inappropriateContent" }, 422),
    );
    await expect(publishGame(game(), text)).resolves.toEqual({
      error: "moderation.inappropriateContent",
    });
  });

  it("reads an answer without an id as a server error", async () => {
    api.mockResolvedValue(json({ grantedRanks: [] }, 201));
    await expect(publishGame(game(), text)).resolves.toEqual({
      error: "serverError",
    });
  });

  it("sends nothing for a game that cannot be published", async () => {
    await expect(publishGame(game({ moves: [] }), text)).resolves.toEqual({
      error: "invalid_input",
    });
    expect(api).not.toHaveBeenCalled();
  });

  it("passes on the call's own failure", async () => {
    api.mockResolvedValue("offline");
    await expect(publishGame(game(), text)).resolves.toEqual({
      error: "offline",
    });
  });
});

describe("the owner's edit", () => {
  it("reads the current text, with an absent description as empty", async () => {
    api.mockResolvedValue(json({ id: "s1", title: "T", description: null }));
    await expect(readSharedGameText("s1")).resolves.toEqual({
      title: "T",
      description: "",
    });
  });

  it("reads a 404 as notFound", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(readSharedGameText("s1")).resolves.toEqual({
      error: "notFound",
    });
  });

  it("sends the trimmed text, and an empty description as null", async () => {
    api.mockResolvedValue(json({ success: true }));
    await expect(updateSharedGame("s1", text)).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenCalledWith("/games/shared/s1", {
      method: "PATCH",
      body: { title: "My game", description: null },
    });
  });
});

describe("withdrawSharedGame", () => {
  it("forgets the publication on the device once withdrawn", async () => {
    await saveGame(game());
    await markGamePublished("local-1", "s1");
    api.mockResolvedValue(json({ success: true }));

    await expect(withdrawSharedGame("s1")).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenCalledWith("/games/shared/s1", { method: "DELETE" });
    expect((await loadSavedGame("local-1"))?.sharedGameId).toBeUndefined();
  });

  it("counts a game no longer there as withdrawn", async () => {
    await saveGame(game());
    await markGamePublished("local-1", "s1");
    api.mockResolvedValue(json({ error: "notFound" }, 404));

    await expect(withdrawSharedGame("s1")).resolves.toEqual({ ok: true });
    expect((await loadSavedGame("local-1"))?.sharedGameId).toBeUndefined();
  });

  it("keeps the publication when the withdrawal failed", async () => {
    await saveGame(game());
    await markGamePublished("local-1", "s1");
    api.mockResolvedValue("offline");

    await expect(withdrawSharedGame("s1")).resolves.toEqual({
      error: "offline",
    });
    expect((await loadSavedGame("local-1"))?.sharedGameId).toBe("s1");
  });
});

describe("acceptTerms", () => {
  it("sends the version the form showed", async () => {
    api.mockResolvedValue(json({ currentVersion: "v2", accepted: true }));
    await expect(acceptTerms("v2")).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenCalledWith("/terms-acceptance", {
      method: "POST",
      body: { termsVersion: "v2" },
    });
  });
});

describe("publishErrorKey", () => {
  it("names the refusals the player can act on, and the rest as generic", () => {
    expect(publishErrorKey("moderation.inappropriateContent")).toBe(
      "sharedGames.publish.errors.inappropriate",
    );
    expect(publishErrorKey("moderation.termsAcceptanceRequired")).toBe(
      "sharedGames.publish.errors.termsRequired",
    );
    expect(publishErrorKey("invalid_title")).toBe(
      "sharedGames.publish.errors.invalidTitle",
    );
    expect(publishErrorKey("illegal_moves")).toBe(
      "sharedGames.publish.errors.generic",
    );
    expect(publishErrorKey("constructor")).toBe(
      "sharedGames.publish.errors.generic",
    );
  });
});
