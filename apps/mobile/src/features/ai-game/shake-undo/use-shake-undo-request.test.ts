import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UseShakeGestureOptions } from "./use-shake-gesture";

const gesture = vi.hoisted(() => ({
  latest: null as UseShakeGestureOptions | null,
}));

vi.mock("./use-shake-gesture", () => ({
  useShakeGesture: (options: UseShakeGestureOptions) => {
    gesture.latest = options;
  },
}));

import {
  type UseShakeUndoRequestOptions,
  useShakeUndoRequest,
} from "./use-shake-undo-request";

type State = Omit<UseShakeUndoRequestOptions, "onRequest">;

const PLAYER_TO_MOVE: State = {
  listening: true,
  canUndo: true,
  awaitingReply: false,
};
const AI_THINKING: State = {
  listening: true,
  canUndo: false,
  awaitingReply: true,
};
const NOTHING_TO_TAKE_BACK: State = {
  listening: true,
  canUndo: false,
  awaitingReply: false,
};

const shake = () =>
  act(() => {
    if (!gesture.latest?.enabled) return;
    gesture.latest.onShake();
  });

const setup = (initial: State) => {
  const onRequest = vi.fn();
  const view = renderHook(
    (state: State) => useShakeUndoRequest({ ...state, onRequest }),
    { initialProps: initial },
  );
  return { onRequest, rerender: view.rerender };
};

beforeEach(() => {
  gesture.latest = null;
});

describe("useShakeUndoRequest", () => {
  it("opens the confirmation when a take-back is possible and the device is shaken", () => {
    const { onRequest } = setup(PLAYER_TO_MOVE);

    shake();

    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it("reads shakes only while listening", () => {
    const { rerender } = setup(PLAYER_TO_MOVE);
    expect(gesture.latest?.enabled).toBe(true);

    rerender({ ...PLAYER_TO_MOVE, listening: false });

    expect(gesture.latest?.enabled).toBe(false);
  });

  it("holds a shake made while the AI is thinking and opens the confirmation once, after the reply", () => {
    const { onRequest, rerender } = setup(AI_THINKING);

    shake();
    shake();
    expect(onRequest).not.toHaveBeenCalled();

    rerender(PLAYER_TO_MOVE);
    expect(onRequest).toHaveBeenCalledTimes(1);

    rerender({ ...PLAYER_TO_MOVE, listening: false });
    rerender(PLAYER_TO_MOVE);
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it("keeps holding the shake through renders while the AI is still thinking", () => {
    const { onRequest, rerender } = setup(AI_THINKING);

    shake();
    rerender({ ...AI_THINKING });
    expect(onRequest).not.toHaveBeenCalled();

    rerender(PLAYER_TO_MOVE);
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it("does nothing when there is nothing to take back", () => {
    const { onRequest, rerender } = setup(NOTHING_TO_TAKE_BACK);

    shake();
    rerender(PLAYER_TO_MOVE);

    expect(onRequest).not.toHaveBeenCalled();
  });

  it("drops a held shake when the game ends before the reply", () => {
    const { onRequest, rerender } = setup(AI_THINKING);

    shake();
    // The AI's move ends the game, or fails: neither a take-back nor a
    // reply to wait for.
    rerender(NOTHING_TO_TAKE_BACK);
    rerender(PLAYER_TO_MOVE);

    expect(onRequest).not.toHaveBeenCalled();
  });

  it("drops a held shake when the screen stops listening", () => {
    const { onRequest, rerender } = setup(AI_THINKING);

    shake();
    rerender({ ...AI_THINKING, listening: false });
    rerender(PLAYER_TO_MOVE);

    expect(onRequest).not.toHaveBeenCalled();
  });

  it("uses the latest onRequest", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      (onRequest: () => void) =>
        useShakeUndoRequest({ ...PLAYER_TO_MOVE, onRequest }),
      { initialProps: first },
    );

    rerender(second);
    shake();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
