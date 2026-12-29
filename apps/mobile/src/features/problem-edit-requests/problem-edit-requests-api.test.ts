import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));
// The chunks' reader lives beside the web's address, whose module loads
// native modules.
vi.mock("../../lib/web-pages", () => ({
  WEB_ORIGIN: "https://www.blindfold-chess.online",
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  asProblemEditRequest,
  fetchProblemEditRequests,
  problemEditRequestErrorKey,
  problemEditRequestProblem,
  problemEditRequestSubmitOf,
  resolveProblemEditRequest,
  submitProblemEditRequest,
} from "./problem-edit-requests-api";

const api = vi.mocked(callMobileApi);

const PROPOSER = {
  userId: "u2",
  username: "ann",
  displayName: "Ann",
  avatarUrl: null,
};
const THEME = {
  id: "t1",
  slug: "fork",
  label: "Fork",
  category: "tactics",
  definition: null,
};
const CHUNK = {
  id: "c1",
  slug: "back-rank",
  title: "Back rank",
  description: null,
  representativeFen: "8/8/8/8/8/8/8/8 w - - 0 1",
  status: "published",
  createdAt: "2026-12-01T00:00:00.000Z",
  likeCount: 0,
  liked: false,
  self: false,
  checked: true,
  author: PROPOSER,
};
const REQUEST = {
  id: "r1",
  themes: [THEME],
  chunks: [CHUNK],
  hiddenTagCount: 1,
  comment: "It is a fork",
  createdAt: "2026-12-02T00:00:00.000Z",
  proposer: PROPOSER,
  self: false,
  checked: true,
};

beforeEach(() => api.mockReset());

describe("asProblemEditRequest", () => {
  it("reads another member's request with the tags it would add", () => {
    const read = asProblemEditRequest(REQUEST);

    expect(read?.themes).toEqual([THEME]);
    expect(read?.chunks.map((chunk) => chunk.slug)).toEqual(["back-rank"]);
    expect(read?.hiddenTagCount).toBe(1);
    expect(read?.proposer).toEqual(PROPOSER);
  });

  it("counts a tag it cannot draw with those the server held back", () => {
    const read = asProblemEditRequest({
      ...REQUEST,
      themes: [THEME, { id: "t2" }],
      chunks: [{ ...CHUNK, title: 5 }],
      hiddenTagCount: 0,
    });

    expect(read?.themes).toEqual([THEME]);
    expect(read?.chunks).toEqual([]);
    expect(read?.hiddenTagCount).toBe(2);
  });

  it("drops another member's request that names no proposer", () => {
    expect(asProblemEditRequest({ ...REQUEST, proposer: null })).toBeNull();
  });

  it("keeps the viewer's own without a proposer, in review until checked", () => {
    const own = { ...REQUEST, proposer: null, self: true, checked: false };

    expect(asProblemEditRequest(own)).toMatchObject({
      proposer: null,
      self: true,
      checked: false,
    });
  });

  it("takes another member's as checked whatever the field says", () => {
    expect(asProblemEditRequest({ ...REQUEST, checked: false })?.checked).toBe(
      true,
    );
  });
});

describe("fetchProblemEditRequests", () => {
  it.each([
    ["puzzle", "/puzzles/p%201/edit-requests?locale=pt-BR"],
    ["memoryPosition", "/position-memory/p%201/edit-requests?locale=pt-BR"],
  ] as const)("asks for the requests of a %s", async (kind, path) => {
    api.mockResolvedValue(
      json({
        owner: true,
        currentThemes: [THEME],
        currentChunks: [],
        requests: [REQUEST, { id: 7 }],
      }),
    );

    const answer = await fetchProblemEditRequests({ kind, id: "p 1" }, "pt-BR");

    expect(api).toHaveBeenCalledExactlyOnceWith(path);
    expect(answer).toMatchObject({
      owner: true,
      currentThemes: [THEME],
      currentChunks: [],
      requests: [{ id: "r1" }],
    });
  });

  it("reads a body of the wrong shape as a failure", async () => {
    api.mockResolvedValue(json({ requests: [] }));

    await expect(
      fetchProblemEditRequests({ kind: "puzzle", id: "p1" }, "en"),
    ).resolves.toBe("failed");
  });
});

describe("what the form sends", () => {
  it("trims the reason and sends none for an empty one", () => {
    const form = { themeIds: ["t1"], chunkIds: [], comment: "  " };

    expect(problemEditRequestSubmitOf(form)).toEqual({
      proposedThemeIds: ["t1"],
      proposedChunkIds: [],
      comment: null,
    });
    expect(
      problemEditRequestSubmitOf({ ...form, comment: " why " }).comment,
    ).toBe("why");
  });

  it("refuses on the device a request that adds nothing or whose reason is too long", () => {
    const submit = { proposedThemeIds: ["t1"], proposedChunkIds: [] };

    expect(problemEditRequestProblem(submit)).toBeNull();
    expect(
      problemEditRequestProblem({ proposedThemeIds: [], proposedChunkIds: [] }),
    ).toBe("nothingToAdd");
    expect(
      problemEditRequestProblem({ ...submit, comment: "a".repeat(2001) }),
    ).toBe("commentTooLong");
  });

  it("posts the request to the problem and answers a request by its id", async () => {
    api.mockResolvedValue(json({ id: "r9" }));
    const submit = { proposedThemeIds: ["t1"], proposedChunkIds: ["c1"] };

    await expect(
      submitProblemEditRequest({ kind: "puzzle", id: "p1" }, submit),
    ).resolves.toEqual({ id: "r9" });
    expect(api.mock.lastCall?.[0]).toBe("/puzzles/p1/edit-requests");

    api.mockResolvedValue(json({ ok: true }));
    await expect(
      resolveProblemEditRequest(
        { kind: "memoryPosition", id: "p1" },
        "r/9",
        "accept",
      ),
    ).resolves.toEqual({ ok: true });
    expect(api.mock.lastCall?.[0]).toBe(
      "/position-memory/p1/edit-requests/r%2F9/accept",
    );
  });
});

describe("problemEditRequestErrorKey", () => {
  it("has words for the codes it knows and a general line for the rest", () => {
    expect(problemEditRequestErrorKey("alreadyHasPending")).toBe(
      "problemEditRequests.errors.alreadyHasPending",
    );
    expect(problemEditRequestErrorKey("termsVersionMismatch")).toBe(
      "problemEditRequests.errors.termsAcceptanceRequired",
    );
    expect(problemEditRequestErrorKey("serverError")).toBe(
      "problemEditRequests.errors.generic",
    );
  });
});
