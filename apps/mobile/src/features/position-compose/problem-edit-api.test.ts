import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// The readers of an error body stay real: what a refusal means is its code.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import {
  captivePortalResponse,
  jsonResponse as json,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  deleteProblem,
  fetchProblemEditSource,
  updateProblem,
} from "./problem-edit-api";

const api = vi.mocked(callMobileApi);

const source = {
  id: "p-1",
  fen: "8/8/8/8/8/8/8/K1k5 w - - 0 1",
  title: "Fork",
  description: "",
  solution: [{ san: "Nf7", note: "" }],
  themeIds: ["t-1"],
  chunkIds: [],
};
const change = { fen: source.fen, title: "Pin", description: "" };

const calls = {
  fetchProblemEditSource: () => fetchProblemEditSource("puzzle", "p-1"),
  updateProblem: () => updateProblem("puzzle", "p-1", change),
  deleteProblem: async () => {
    const error = await deleteProblem("puzzle", "p-1");
    return error === null ? null : { error };
  },
};
const everyCall = Object.entries(calls);

beforeEach(() => {
  api.mockReset();
});

describe.each(everyCall)("a failure of %s", (_name, call) => {
  it.each(["signedOut", "offline", "unavailable"] as const)(
    "is %s when there was no response for that reason",
    async (failure) => {
      api.mockResolvedValue(failure);
      expect(await call()).toEqual({ error: failure });
    },
  );

  it("is the name in the body, or serverError without one", async () => {
    api.mockResolvedValueOnce(json({ error: "rateLimited" }, 429));
    expect(await call()).toEqual({ error: "rateLimited" });
    api.mockResolvedValueOnce(new Response("", { status: 500 }));
    expect(await call()).toEqual({ error: "serverError" });
  });

  it("is serverError for a 200 that something else answered", async () => {
    api.mockResolvedValueOnce(captivePortalResponse());
    expect(await call()).toEqual({ error: "serverError" });
    api.mockResolvedValueOnce(json({}));
    expect(await call()).toEqual({ error: "serverError" });
  });

  it("does not reject when the call itself throws", async () => {
    api.mockRejectedValueOnce(new Error("storage"));
    expect(await call()).toEqual({ error: "serverError" });
  });
});

describe("fetchProblemEditSource", () => {
  it.each([
    ["puzzle", "/puzzles/p%2F1/edit"],
    ["memory", "/position-memory/p%2F1/edit"],
  ] as const)("reads a %s from %s", async (kind, path) => {
    api.mockResolvedValue(json(source));
    expect(await fetchProblemEditSource(kind, "p/1")).toEqual(source);
    expect(api).toHaveBeenCalledExactlyOnceWith(path, undefined);
  });

  it("is notFound for a problem that is gone or another member's", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    expect(await fetchProblemEditSource("puzzle", "p-1")).toEqual({
      error: "notFound",
    });
  });

  it.each([
    { fen: null },
    { description: null },
    { solution: undefined },
    { solution: [{ san: "Nf7" }] },
    { solution: ["Nf7"] },
    { themeIds: [1] },
    { chunkIds: null },
  ])("does not take a source with %o", async (wrong) => {
    api.mockResolvedValue(json({ ...source, ...wrong }));
    expect(await fetchProblemEditSource("puzzle", "p-1")).toEqual({
      error: "serverError",
    });
  });
});

describe("updateProblem", () => {
  it.each([
    ["puzzle", "/puzzles/p-1"],
    ["memory", "/position-memory/p-1"],
  ] as const)("patches a %s at %s", async (kind, path) => {
    api.mockResolvedValue(json({ id: "p-1" }));
    expect(await updateProblem(kind, "p-1", change)).toEqual({ id: "p-1" });
    expect(api).toHaveBeenCalledExactlyOnceWith(path, {
      method: "PATCH",
      body: change,
    });
  });
});

describe("deleteProblem", () => {
  it.each([
    ["puzzle", "/puzzles/p-1"],
    ["memory", "/position-memory/p-1"],
  ] as const)("deletes a %s at %s", async (kind, path) => {
    api.mockResolvedValue(json({ success: true }));
    expect(await deleteProblem(kind, "p-1")).toBeNull();
    expect(api).toHaveBeenCalledExactlyOnceWith(path, { method: "DELETE" });
  });

  it("counts a problem that is already gone as deleted", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    expect(await deleteProblem("puzzle", "p-1")).toBeNull();
  });

  it("does not take a 404 from something else for a deletion", async () => {
    api.mockResolvedValue(new Response("Not Found", { status: 404 }));
    expect(await deleteProblem("puzzle", "p-1")).toBe("serverError");
  });
});
