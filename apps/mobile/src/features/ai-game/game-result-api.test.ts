import { beforeEach, describe, expect, it, vi } from "vitest";

// The real module pulls in the Supabase client and React Native, which do
// not load under vitest.
vi.mock("../../auth/api-client", () => ({
  callMobileApi: vi.fn(),
  errorCodeOf: vi.fn(),
}));

import { callMobileApi } from "../../auth/api-client";
import { parseAiGameResultGrant, saveAiGameResult } from "./game-result-api";

const api = vi.mocked(callMobileApi);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const exp = {
  earnedExp: 30,
  totalExp: 1200,
  level: 7,
  levelUp: false,
  progressPercent: 42,
};

const report = {
  gameId: "00000000-0000-4000-8000-000000000000",
  result: "win" as const,
  skillLevel: 3,
  playerMoveCount: 20,
  aidedMoveCount: 1,
};

beforeEach(() => {
  api.mockReset();
});

describe("parseAiGameResultGrant", () => {
  it("reads the Exp and the granted ranks", () => {
    expect(
      parseAiGameResultGrant({ success: true, exp, grantedRanks: ["1kyu"] }),
    ).toEqual({ exp, grantedRanks: ["1kyu"] });
  });

  it("reads an answer without a rank list as no rank granted", () => {
    expect(parseAiGameResultGrant({ success: true, exp })).toEqual({
      exp,
      grantedRanks: [],
    });
  });

  it("keeps the Exp when the rank list holds something else", () => {
    expect(
      parseAiGameResultGrant({ exp, grantedRanks: ["1dan", 3, null] }),
    ).toEqual({ exp, grantedRanks: ["1dan"] });
    expect(parseAiGameResultGrant({ exp, grantedRanks: "1dan" })).toEqual({
      exp,
      grantedRanks: [],
    });
  });

  it("reads an Exp missing its level-up or progress as none", () => {
    expect(
      parseAiGameResultGrant({
        exp: { earnedExp: 30, totalExp: 1200, level: 7 },
        grantedRanks: ["1kyu"],
      }),
    ).toEqual({ exp: null, grantedRanks: ["1kyu"] });
  });

  it("reads a body with no Exp (a game with no moves) as none", () => {
    expect(parseAiGameResultGrant({ success: true })).toEqual({
      exp: null,
      grantedRanks: [],
    });
    expect(parseAiGameResultGrant(undefined)).toEqual({
      exp: null,
      grantedRanks: [],
    });
  });
});

describe("saveAiGameResult", () => {
  it("sends the rank evidence with the report and reads the grant", async () => {
    api.mockResolvedValue(
      json({ success: true, exp, grantedRanks: ["1kyu", "1dan"] }),
    );
    const rankEvidence = {
      moveCount: 40,
      playSettings: {
        boardVisibility: "peek",
        showOwnPieces: true,
        showOpponentPieces: true,
        pieceShapeMode: "normal",
        pieceColors: "normal",
        pawnHideMode: "none",
      },
      playSettingsLog: [],
      operationTotals: { peeks: 0, movePeeks: 0, undos: 0, invalidMoves: 0 },
      startingFen: null,
      setupPlies: null,
    } as const;

    await expect(
      saveAiGameResult({ ...report, rankEvidence }),
    ).resolves.toEqual({ exp, grantedRanks: ["1kyu", "1dan"] });
    expect(api).toHaveBeenCalledWith("/games/results", {
      method: "POST",
      body: {
        gameId: report.gameId,
        result: "win",
        playerMoveCount: 20,
        aidedMoveCount: 1,
        rankEvidence,
        engine: { kind: "stockfish", skillLevel: 3 },
      },
    });
  });

  it("answers null when the server could not be asked", async () => {
    api.mockResolvedValue(json({ error: "boom" }, 500));
    await expect(saveAiGameResult(report)).resolves.toBeNull();
  });
});
