import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("./moderation-api", () => ({
  blockPlayer: vi.fn(),
  unblockPlayer: vi.fn(),
}));

import {
  blockWithUndo,
  subscribeBlockUndone,
  unblockWithUndo,
} from "./block-actions";
import { blockPlayer, unblockPlayer } from "./moderation-api";
import { takeModerationNotice } from "./moderation-notice";

const block = vi.mocked(blockPlayer);
const unblock = vi.mocked(unblockPlayer);
const player = { userId: "u1", name: "Alice" };

let callbacks: {
  onBlocked: Mock<(userId: string) => void>;
  onUnblocked: Mock<(userId: string) => void>;
};

beforeEach(() => {
  block.mockReset();
  unblock.mockReset();
  takeModerationNotice();
  callbacks = {
    onBlocked: vi.fn<(userId: string) => void>(),
    onUnblocked: vi.fn<(userId: string) => void>(),
  };
});

describe("blockWithUndo", () => {
  it("blocks at once and offers Undo, which unblocks", async () => {
    block.mockResolvedValue({ blocked: true });
    unblock.mockResolvedValue({ blocked: false });

    await expect(blockWithUndo(player, callbacks)).resolves.toBe(true);
    expect(callbacks.onBlocked).toHaveBeenCalledWith("u1");

    const notice = takeModerationNotice();
    expect(notice).toMatchObject({ kind: "blocked", name: "Alice" });
    if (notice?.kind !== "blocked") throw new Error("no block notice");
    notice.undo();
    await vi.waitFor(() =>
      expect(callbacks.onUnblocked).toHaveBeenCalledWith("u1"),
    );
    // A landed Undo says nothing more.
    expect(takeModerationNotice()).toBeNull();
  });

  it("blocks the author, not the comment, when the sheet was opened from a comment on a published game", async () => {
    block.mockResolvedValue({ blocked: true });

    await blockWithUndo(
      {
        ...player,
        reportTarget: { targetType: "game_comment", targetId: "comment-1" },
      },
      callbacks,
    );
    expect(block).toHaveBeenCalledWith("u1");
    expect(callbacks.onBlocked).toHaveBeenCalledWith("u1");
  });

  it("says why when the block fails, and changes nothing", async () => {
    block.mockResolvedValue({ error: "offline" });

    await expect(blockWithUndo(player, callbacks)).resolves.toBe(false);
    expect(callbacks.onBlocked).not.toHaveBeenCalled();
    expect(takeModerationNotice()).toMatchObject({
      kind: "failed",
      errorKey: "moderation.errors.offline",
    });
  });

  it("says why when the Undo fails", async () => {
    block.mockResolvedValue({ blocked: true });
    unblock.mockResolvedValue({ error: "serverError" });
    await blockWithUndo(player, callbacks);

    const notice = takeModerationNotice();
    if (notice?.kind !== "blocked") throw new Error("no block notice");
    notice.undo();
    await vi.waitFor(() =>
      expect(takeModerationNotice()).toMatchObject({
        kind: "failed",
        errorKey: "moderation.errors.generic",
      }),
    );
    expect(callbacks.onUnblocked).not.toHaveBeenCalled();
  });
});

describe("subscribeBlockUndone", () => {
  /** Blocks, then presses the notice's Undo and waits for its answer. */
  async function blockAndUndo() {
    block.mockResolvedValue({ blocked: true });
    await blockWithUndo(player, callbacks);
    const notice = takeModerationNotice();
    if (notice?.kind !== "blocked") throw new Error("no block notice");
    notice.undo();
    await vi.waitFor(() => expect(unblock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("hears of an Undo that landed, after the page's own callback, until it stops", async () => {
    unblock.mockResolvedValue({ blocked: false });
    const calls: string[] = [];
    callbacks.onUnblocked.mockImplementation(() => void calls.push("callback"));
    const stop = subscribeBlockUndone(() => calls.push("listener"));

    await blockAndUndo();
    expect(calls).toEqual(["callback", "listener"]);

    stop();
    await blockAndUndo();
    expect(calls).toEqual(["callback", "listener", "callback"]);
  });

  it("hears nothing of a block, nor of an Undo that failed", async () => {
    unblock.mockResolvedValue({ error: "offline" });
    const listener = vi.fn();
    const stop = subscribeBlockUndone(listener);
    await blockAndUndo();
    stop();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("unblockWithUndo", () => {
  it("unblocks at once and offers Undo, which blocks again", async () => {
    unblock.mockResolvedValue({ blocked: false });
    block.mockResolvedValue({ blocked: true });

    await expect(unblockWithUndo(player, callbacks)).resolves.toBe(true);
    expect(callbacks.onUnblocked).toHaveBeenCalledWith("u1");

    const notice = takeModerationNotice();
    expect(notice).toMatchObject({ kind: "unblocked", name: "Alice" });
    if (notice?.kind !== "unblocked") throw new Error("no unblock notice");
    notice.undo();
    await vi.waitFor(() =>
      expect(callbacks.onBlocked).toHaveBeenCalledWith("u1"),
    );
  });
});
