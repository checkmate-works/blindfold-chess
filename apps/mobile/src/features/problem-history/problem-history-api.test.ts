import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchProblemHistory,
  parseProblemHistory,
  problemHistoryPath,
} from "./problem-history-api";

const api = vi.mocked(callMobileApi);

const LINE = [{ san: "Qh7+", note: "forced" }];
const CHANGES = [
  { field: "title", from: "Old", to: "New" },
  { field: "description", from: null, to: "Text" },
  { field: "description", withheld: true },
  { field: "fen", from: "8/8/8/8/8/8/8/8 w - - 0 1", to: "8/8/8/8/8/8/8/8 b" },
  { field: "solution", from: [], to: [LINE], notesWithheld: false },
];
const revision = (changes: unknown) => ({
  id: "r1",
  createdAt: "2026-12-01T00:00:00.000Z",
  changes,
});

describe("problemHistoryPath", () => {
  it("names the route of each kind of problem", () => {
    expect(problemHistoryPath({ kind: "puzzle", id: "a b" })).toBe(
      "/puzzles/a%20b/history",
    );
    expect(problemHistoryPath({ kind: "memoryPosition", id: "p1" })).toBe(
      "/position-memory/p1/history",
    );
  });
});

describe("parseProblemHistory", () => {
  it("reads every kind of change", () => {
    const body = { revisions: [revision(CHANGES)] };
    expect(parseProblemHistory(body)).toEqual(body);
  });

  it.each([
    ["a field this version does not know", { field: "themes", from: 1, to: 2 }],
    ["a title without its values", { field: "title", from: "Old" }],
    ["a position that is not text", { field: "fen", from: null, to: "8/8" }],
    [
      "a solution move without a san",
      {
        field: "solution",
        from: [],
        to: [[{ note: null }]],
        notesWithheld: false,
      },
    ],
    [
      "a solution that does not say whether its notes are withheld",
      { field: "solution", from: [], to: [LINE] },
    ],
    ["something that is no change", "title"],
  ])("drops %s and keeps the edit", (_label, change) => {
    expect(
      parseProblemHistory({ revisions: [revision([change, CHANGES[0]])] }),
    ).toEqual({ revisions: [revision([CHANGES[0]])] });
    expect(parseProblemHistory({ revisions: [revision([change])] })).toEqual({
      revisions: [revision([])],
    });
  });

  it("drops an entry that is not an edit", () => {
    expect(
      parseProblemHistory({
        revisions: [{ id: "r0" }, revision("title"), null, revision([])],
      }),
    ).toEqual({ revisions: [revision([])] });
  });

  it.each([["<html>"], [{}], [{ revisions: "none" }]])("rejects %j", (body) => {
    expect(parseProblemHistory(body)).toBeUndefined();
  });
});

describe("fetchProblemHistory", () => {
  beforeEach(() => api.mockReset());

  it("asks with the session's token when there is one, and without it signed out", async () => {
    api.mockResolvedValue(json({ revisions: [] }));

    expect(await fetchProblemHistory({ kind: "puzzle", id: "p1" })).toEqual({
      revisions: [],
    });
    expect(api).toHaveBeenCalledWith("/puzzles/p1/history", {
      tokenOptional: true,
    });
  });

  it("is notFound on a 404 and failed on anything else", async () => {
    const problem = { kind: "memoryPosition", id: "p1" } as const;
    api.mockResolvedValueOnce(json({ error: "notFound" }, 404));
    expect(await fetchProblemHistory(problem)).toBe("notFound");
    api.mockResolvedValueOnce(json({}));
    expect(await fetchProblemHistory(problem)).toBe("failed");
    api.mockResolvedValueOnce("offline");
    expect(await fetchProblemHistory(problem)).toBe("failed");
  });
});
