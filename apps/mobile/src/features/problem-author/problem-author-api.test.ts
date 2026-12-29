import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchProblemAuthor,
  parseProblemAuthor,
  problemAuthorPath,
} from "./problem-author-api";

const api = vi.mocked(callMobileApi);

const PLAYER = {
  userId: "u2",
  username: "author",
  displayName: "The Author",
  avatarUrl: "https://storage.test/a.webp",
};

describe("problemAuthorPath", () => {
  it("names the route of each kind of problem", () => {
    expect(problemAuthorPath({ kind: "puzzle", id: "a b" })).toBe(
      "/puzzles/a%20b/author",
    );
    expect(problemAuthorPath({ kind: "memoryPosition", id: "p1" })).toBe(
      "/position-memory/p1/author",
    );
  });
});

describe("parseProblemAuthor", () => {
  it("reads another member", () => {
    expect(parseProblemAuthor({ author: PLAYER, self: false })).toEqual({
      player: PLAYER,
      self: false,
      pendingEditRequests: 0,
    });
  });

  it("reads the viewer's own problem and a problem with no one to show", () => {
    expect(parseProblemAuthor({ author: null, self: true })).toEqual({
      player: null,
      self: true,
      pendingEditRequests: 0,
    });
    expect(parseProblemAuthor({ author: null, self: false })).toEqual({
      player: null,
      self: false,
      pendingEditRequests: 0,
    });
  });

  it("reads how many pattern suggestions wait, and none from a server that sends no count", () => {
    const pending = (pendingEditRequests: unknown) =>
      parseProblemAuthor({ author: null, self: true, pendingEditRequests })
        ?.pendingEditRequests;

    expect(pending(3)).toBe(3);
    expect(pending(undefined)).toBe(0);
    expect(pending(-1)).toBe(0);
    expect(pending("3")).toBe(0);
  });

  it("carries over only the fields the app draws", () => {
    const parsed = parseProblemAuthor({
      author: { ...PLAYER, bio: "hello", flair: "GM" },
      self: false,
    });

    expect(parsed?.player).toEqual(PLAYER);
  });

  it("reads a missing or mistyped avatar as none", () => {
    const { avatarUrl: _avatarUrl, ...withoutAvatar } = PLAYER;

    expect(
      parseProblemAuthor({ author: withoutAvatar, self: false })?.player
        ?.avatarUrl,
    ).toBeNull();
    expect(
      parseProblemAuthor({ author: { ...PLAYER, avatarUrl: 7 }, self: false })
        ?.player?.avatarUrl,
    ).toBeNull();
  });

  it.each([
    ["not an object", "<html>"],
    ["no self flag", { author: null }],
    ["an author without an id", { author: { username: "a" }, self: false }],
    [
      "a mistyped display name",
      { author: { ...PLAYER, displayName: 1 }, self: false },
    ],
  ])("rejects %s", (_label, body) => {
    expect(parseProblemAuthor(body)).toBeUndefined();
  });
});

describe("fetchProblemAuthor", () => {
  beforeEach(() => api.mockReset());

  it("asks with the session's token and reads the author", async () => {
    api.mockResolvedValue(json({ author: PLAYER, self: false }));

    expect(await fetchProblemAuthor({ kind: "puzzle", id: "p1" })).toEqual({
      player: PLAYER,
      self: false,
      pendingEditRequests: 0,
    });
    expect(api).toHaveBeenCalledWith("/puzzles/p1/author");
  });

  it.each([
    ["signed out", "signedOut" as const],
    ["offline", "offline" as const],
    ["a refusal or a server without the route", json({ error: "x" }, 404)],
    ["a body of the wrong shape", json({ author: "someone" })],
  ])("shows no author when %s", async (_label, response) => {
    api.mockResolvedValue(response);

    expect(
      await fetchProblemAuthor({ kind: "memoryPosition", id: "p1" }),
    ).toBeNull();
  });
});
