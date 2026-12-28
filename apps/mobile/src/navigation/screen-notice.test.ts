import { createElement, useEffect } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ScreenNoticeSnackbar } from "./ScreenNoticeSnackbar";
import {
  NOTICE_CLAIM_WINDOW_MS,
  getScreenNotice,
  postScreenNotice,
  subscribeScreenNotice,
  takeScreenNotice,
} from "./screen-notice";

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useFocusEffect: (effect: () => () => void) => useEffect(effect, [effect]),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../components/Snackbar", () => ({
  Snackbar: ({
    message,
    actionLabel,
  }: {
    message: string;
    actionLabel?: string;
  }) =>
    createElement("div", { "data-testid": "snackbar" }, message, actionLabel),
}));
vi.mock("../features/game-history/game-history", () => ({
  restoreSavedGame: vi.fn(),
  restoreSavedGames: vi.fn(),
}));

afterEach(() => {
  cleanup();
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

describe("the snackbar of a notice about a problem being written", () => {
  it.each([
    [{ kind: "positionDraftSaved" }, "positionCompose.notice.draftSaved"],
    [{ kind: "positionDraftDeleted" }, "positionCompose.notice.draftDeleted"],
    [
      { kind: "positionPublished", as: "puzzle" },
      "puzzleCompose.notice.published",
    ],
    [
      { kind: "positionPublished", as: "memory" },
      "memoryCompose.notice.published",
    ],
    [{ kind: "positionUpdated", as: "puzzle" }, "puzzleCompose.notice.updated"],
    [{ kind: "positionUpdated", as: "memory" }, "memoryCompose.notice.updated"],
    [{ kind: "positionDeleted", as: "puzzle" }, "puzzleCompose.notice.deleted"],
    [{ kind: "positionDeleted", as: "memory" }, "memoryCompose.notice.deleted"],
  ] as const)("says %o in one line with no action", (notice, message) => {
    postScreenNotice(notice);

    render(createElement(ScreenNoticeSnackbar));

    expect(screen.getByTestId("snackbar").textContent).toBe(message);
    expect(getScreenNotice()).toBeNull();
  });
});
