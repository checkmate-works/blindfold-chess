import { beforeEach, describe, expect, it, vi } from "vitest";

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
  blockPlayer,
  fetchBlockedPlayers,
  reportPlayer,
  sendReport,
  unblockPlayer,
} from "./moderation-api";

const api = vi.mocked(callMobileApi);

beforeEach(() => {
  api.mockReset();
});

describe("reportPlayer", () => {
  it("reports the member as a user target, with the details", async () => {
    api.mockResolvedValue(json({ success: true, alreadyReported: false }));

    await expect(reportPlayer("u1", "other", "rude name")).resolves.toEqual({
      alreadyReported: false,
    });
    expect(api).toHaveBeenCalledWith("/reports", {
      method: "POST",
      body: {
        targetType: "user",
        targetId: "u1",
        reason: "other",
        details: "rude name",
      },
    });
  });

  it("leaves empty details out of the request", async () => {
    api.mockResolvedValue(json({ success: true, alreadyReported: true }));

    await expect(reportPlayer("u1", "spam", "")).resolves.toEqual({
      alreadyReported: true,
    });
    expect(api.mock.calls[0]?.[1]?.body).toEqual({
      targetType: "user",
      targetId: "u1",
      reason: "spam",
    });
  });

  it("hands back the server's refusal code", async () => {
    api.mockResolvedValue(json({ error: "rateLimited" }, 429));
    await expect(reportPlayer("u1", "spam")).resolves.toEqual({
      error: "rateLimited",
    });
  });

  it("is offline when the request never reached the server", async () => {
    api.mockResolvedValue("offline");
    await expect(reportPlayer("u1", "spam")).resolves.toEqual({
      error: "offline",
    });
  });

  it("is a server error when a 2xx answer is not a report result", async () => {
    api.mockResolvedValue(json({ ok: true }));
    await expect(reportPlayer("u1", "spam")).resolves.toEqual({
      error: "serverError",
    });
  });
});

describe("sendReport", () => {
  it("reports a comment as a topic_post target, naming the comment", async () => {
    api.mockResolvedValue(json({ success: true, alreadyReported: false }));

    await expect(
      sendReport(
        { targetType: "topic_post", targetId: "post-1" },
        "harassment",
        "insults",
      ),
    ).resolves.toEqual({ alreadyReported: false });
    expect(api).toHaveBeenCalledWith("/reports", {
      method: "POST",
      body: {
        targetType: "topic_post",
        targetId: "post-1",
        reason: "harassment",
        details: "insults",
      },
    });
  });

  it("reports a member as a user target", async () => {
    api.mockResolvedValue(json({ success: true, alreadyReported: true }));

    await expect(
      sendReport({ targetType: "user", targetId: "u1" }, "spam"),
    ).resolves.toEqual({ alreadyReported: true });
    expect(api.mock.calls[0]?.[1]?.body).toEqual({
      targetType: "user",
      targetId: "u1",
      reason: "spam",
    });
  });

  it("reports a published game as a game target, naming the game", async () => {
    api.mockResolvedValue(json({ success: true, alreadyReported: false }));

    await expect(
      sendReport({ targetType: "game", targetId: "game-1" }, "hate"),
    ).resolves.toEqual({ alreadyReported: false });
    expect(api.mock.calls[0]?.[1]?.body).toEqual({
      targetType: "game",
      targetId: "game-1",
      reason: "hate",
    });
  });

  it("reports a comment on a published game as a game_comment target, naming the comment", async () => {
    api.mockResolvedValue(json({ success: true, alreadyReported: true }));

    await expect(
      sendReport({ targetType: "game_comment", targetId: "comment-1" }, "spam"),
    ).resolves.toEqual({ alreadyReported: true });
    expect(api.mock.calls[0]?.[1]?.body).toEqual({
      targetType: "game_comment",
      targetId: "comment-1",
      reason: "spam",
    });
  });

  it("hands back the server's refusal code for a comment", async () => {
    api.mockResolvedValue(json({ error: "targetNotFound" }, 404));
    await expect(
      sendReport({ targetType: "topic_post", targetId: "post-1" }, "spam"),
    ).resolves.toEqual({ error: "targetNotFound" });
  });
});

describe("blockPlayer", () => {
  it("posts the member's id and confirms the block", async () => {
    api.mockResolvedValue(json({ blocked: true }));

    await expect(blockPlayer("u1")).resolves.toEqual({ blocked: true });
    expect(api).toHaveBeenCalledWith("/blocks", {
      method: "POST",
      body: { userId: "u1" },
    });
  });

  it("hands back the server's refusal code", async () => {
    api.mockResolvedValue(json({ error: "userNotFound" }, 404));
    await expect(blockPlayer("u1")).resolves.toEqual({ error: "userNotFound" });
  });

  it("does not take an answer that says the member is not blocked", async () => {
    api.mockResolvedValue(json({ blocked: false }));
    await expect(blockPlayer("u1")).resolves.toEqual({ error: "serverError" });
  });

  it("is a server error for a refusal whose body names no code", async () => {
    api.mockResolvedValue(new Response("Bad gateway", { status: 502 }));
    await expect(blockPlayer("u1")).resolves.toEqual({ error: "serverError" });
  });
});

describe("unblockPlayer", () => {
  it("deletes the block by the member's id, encoded in the path", async () => {
    api.mockResolvedValue(json({ blocked: false }));

    await expect(unblockPlayer("u/1")).resolves.toEqual({ blocked: false });
    expect(api).toHaveBeenCalledWith("/blocks/u%2F1", { method: "DELETE" });
  });

  it("does not take an answer that says the member is still blocked", async () => {
    api.mockResolvedValue(json({ blocked: true }));
    await expect(unblockPlayer("u1")).resolves.toEqual({
      error: "serverError",
    });
  });

  it("is signed out when the session is gone", async () => {
    api.mockResolvedValue("signedOut");
    await expect(unblockPlayer("u1")).resolves.toEqual({ error: "signedOut" });
  });
});

describe("fetchBlockedPlayers", () => {
  const blocked = {
    userId: "u1",
    username: "alice",
    displayName: "Alice",
    blockedAt: "2026-12-10T09:00:00.000Z",
  };

  it("reads the list, keeping members whose names are gone", async () => {
    const gone = {
      ...blocked,
      userId: "u2",
      username: null,
      displayName: null,
    };
    api.mockResolvedValue(json({ blocks: [blocked, gone] }));

    await expect(fetchBlockedPlayers()).resolves.toEqual([blocked, gone]);
    expect(api).toHaveBeenCalledWith("/blocks");
  });

  it("drops a malformed entry rather than the whole list", async () => {
    api.mockResolvedValue(
      json({
        blocks: [blocked, { userId: 3 }, { ...blocked, blockedAt: null }],
      }),
    );
    await expect(fetchBlockedPlayers()).resolves.toEqual([blocked]);
  });

  it("is a server error for a body without the list", async () => {
    api.mockResolvedValue(json({ players: [] }));
    await expect(fetchBlockedPlayers()).resolves.toEqual({
      error: "serverError",
    });
  });

  it("passes the call's own failure through", async () => {
    api.mockResolvedValue("offline");
    await expect(fetchBlockedPlayers()).resolves.toEqual({ error: "offline" });
  });
});
