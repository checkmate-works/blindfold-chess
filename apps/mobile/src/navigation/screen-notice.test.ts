import { afterEach, describe, expect, it, vi } from "vitest";

import {
  NOTICE_CLAIM_WINDOW_MS,
  coverScreenNotice,
  getScreenNotice,
  postScreenNotice,
  subscribeScreenNotice,
  takeScreenNotice,
  uncoverScreenNotice,
} from "./screen-notice";

afterEach(() => {
  uncoverScreenNotice();
  takeScreenNotice();
  // Forget the notice last taken too, which a later cover would hold.
  coverScreenNotice();
  uncoverScreenNotice();
  takeScreenNotice();
});

describe("screen notice", () => {
  it("is taken once: a second screen finds nothing", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);

    expect(takeScreenNotice(1500)).toEqual({
      kind: "gameSaved",
      gameId: "game-1",
      postedAt: 1000,
    });
    expect(takeScreenNotice(1500)).toBeNull();
    expect(getScreenNotice()).toBeNull();
  });

  it("drops a notice nobody took within the claim window", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);

    expect(takeScreenNotice(1000 + NOTICE_CLAIM_WINDOW_MS + 1)).toBeNull();
    expect(getScreenNotice()).toBeNull();
  });

  it("is still fresh at the end of the claim window", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);

    expect(takeScreenNotice(1000 + NOTICE_CLAIM_WINDOW_MS)?.kind).toBe(
      "gameSaved",
    );
  });

  it("replaces a notice not yet taken with the newer one", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);
    postScreenNotice({ kind: "sessionQuit", recorded: true }, 1100);

    expect(takeScreenNotice(1200)).toEqual({
      kind: "sessionQuit",
      recorded: true,
      postedAt: 1100,
    });
  });

  it("tells subscribers when a notice is posted and when it is taken", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeScreenNotice(listener);

    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);
    takeScreenNotice(1000);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    postScreenNotice({ kind: "gameSaved", gameId: "game-2" }, 1000);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("taking nothing tells nobody", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeScreenNotice(listener);

    expect(takeScreenNotice()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});

describe("a notice under a screen the app opened over it", () => {
  const LONG = 10 * NOTICE_CLAIM_WINDOW_MS;

  it("holds a waiting notice and shows it fresh once uncovered", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);

    coverScreenNotice(1100);
    expect(getScreenNotice()).toBeNull();

    uncoverScreenNotice({ now: 1100 + LONG });
    expect(takeScreenNotice(1100 + LONG)).toEqual({
      kind: "gameSaved",
      gameId: "game-1",
      postedAt: 1100 + LONG,
    });
  });

  it("holds the notice a snackbar had just taken", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);
    takeScreenNotice(1050);

    coverScreenNotice(1100);
    uncoverScreenNotice({ now: 1100 + LONG });

    expect(takeScreenNotice(1100 + LONG)?.kind).toBe("gameSaved");
  });

  it("leaves alone a notice taken before the claim window", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);
    takeScreenNotice(1050);

    coverScreenNotice(1000 + NOTICE_CLAIM_WINDOW_MS + 1);
    uncoverScreenNotice({ now: 1000 + LONG });

    expect(getScreenNotice()).toBeNull();
  });

  it("keeps a notice posted while covered, however long the cover lasts", () => {
    coverScreenNotice(1000);
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1200);

    uncoverScreenNotice({ now: 1200 + LONG });

    expect(takeScreenNotice(1200 + LONG)?.kind).toBe("gameSaved");
  });

  it("posts nothing on an uncover with no cover before it", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);
    takeScreenNotice(1050);

    uncoverScreenNotice({ now: 1100 });

    expect(getScreenNotice()).toBeNull();
  });

  it("shows a held notice once", () => {
    postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);
    coverScreenNotice(1100);
    uncoverScreenNotice({ now: 2000 });
    takeScreenNotice(2000);

    uncoverScreenNotice({ now: 3000 });

    expect(getScreenNotice()).toBeNull();
  });

  describe("when the player registered behind the cover", () => {
    it.each([
      { kind: "trainingEnded" } as const,
      { kind: "sessionQuit", recorded: false } as const,
    ])("drops a held $kind", (notice) => {
      postScreenNotice(notice, 1000);
      coverScreenNotice(1100);

      uncoverScreenNotice({ dropRunEnd: true, now: 1100 + LONG });

      expect(getScreenNotice()).toBeNull();
    });

    it("drops a run-end notice the snackbar had already taken", () => {
      postScreenNotice({ kind: "trainingEnded" }, 1000);
      takeScreenNotice(1050);
      coverScreenNotice(1100);

      uncoverScreenNotice({ dropRunEnd: true, now: 1100 + LONG });

      expect(getScreenNotice()).toBeNull();
    });

    it("still shows a saved game, whose Resume has not gone stale", () => {
      postScreenNotice({ kind: "gameSaved", gameId: "game-1" }, 1000);
      coverScreenNotice(1100);

      uncoverScreenNotice({ dropRunEnd: true, now: 1100 + LONG });

      expect(takeScreenNotice(1100 + LONG)?.kind).toBe("gameSaved");
    });

    it("holds nothing over to the next cover", () => {
      postScreenNotice({ kind: "trainingEnded" }, 1000);
      coverScreenNotice(1100);
      uncoverScreenNotice({ dropRunEnd: true, now: 2000 });

      coverScreenNotice(2100);
      uncoverScreenNotice({ now: 2200 });

      expect(getScreenNotice()).toBeNull();
    });
  });
});
