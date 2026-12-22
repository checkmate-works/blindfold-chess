import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  REPLAY_INITIAL_DELAY_MS,
  REPLAY_MOVE_INTERVAL_MS,
} from "@blindfold-chess/features/common";

import { useAutoReplay } from "./useAutoReplay";

describe("useAutoReplay", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("opens on the final position, not playing", () => {
    const { result } = renderHook(() => useAutoReplay(4));
    expect(result.current.ply).toBe(4);
    expect(result.current.playing).toBe(false);
  });

  it("restarts from the beginning when played from the end", () => {
    const { result } = renderHook(() => useAutoReplay(2));
    act(() => result.current.togglePlay());
    expect(result.current.ply).toBe(0);
    expect(result.current.playing).toBe(true);

    act(() => vi.advanceTimersByTime(REPLAY_INITIAL_DELAY_MS));
    expect(result.current.ply).toBe(1);
    act(() => vi.advanceTimersByTime(REPLAY_MOVE_INTERVAL_MS));
    expect(result.current.ply).toBe(2);
    expect(result.current.playing).toBe(false);
  });

  it("plays on from a position partway through", () => {
    const { result } = renderHook(() => useAutoReplay(3));
    act(() => result.current.goTo(1));
    act(() => result.current.togglePlay());
    act(() => vi.advanceTimersByTime(REPLAY_INITIAL_DELAY_MS));
    expect(result.current.ply).toBe(2);
  });

  it("pauses on toggle and on a manual step", () => {
    const { result } = renderHook(() => useAutoReplay(5));
    act(() => result.current.togglePlay());
    act(() => vi.advanceTimersByTime(REPLAY_INITIAL_DELAY_MS));
    act(() => result.current.togglePlay());
    expect(result.current.playing).toBe(false);
    act(() => vi.advanceTimersByTime(REPLAY_MOVE_INTERVAL_MS * 3));
    expect(result.current.ply).toBe(1);

    act(() => result.current.togglePlay());
    act(() => result.current.goTo(4));
    expect(result.current.playing).toBe(false);
    act(() => vi.advanceTimersByTime(REPLAY_MOVE_INTERVAL_MS * 3));
    expect(result.current.ply).toBe(4);
  });

  it("does nothing for a game with no moves", () => {
    const { result } = renderHook(() => useAutoReplay(0));
    act(() => result.current.togglePlay());
    expect(result.current.playing).toBe(false);
  });
});
