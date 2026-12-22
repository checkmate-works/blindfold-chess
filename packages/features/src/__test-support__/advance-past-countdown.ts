import { act } from "@testing-library/react";
import { vi } from "vitest";

/**
 * Runs a session's 3-2-1 countdown out under fake timers. One `act()` per
 * tick, so that React flushes between 3, 2, 1, 0 and the start.
 */
export function advancePastCountdown() {
  act(() => vi.advanceTimersByTime(1000));
  act(() => vi.advanceTimersByTime(1000));
  act(() => vi.advanceTimersByTime(1000));
  act(() => vi.advanceTimersByTime(500));
}
