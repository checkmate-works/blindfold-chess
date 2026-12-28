import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";

import { isHiddenHere } from "../topic-comments/comment-thread";
import { useHiddenByMe } from "./use-hidden-by-me";

const row = (id: string, userId: string) => ({ id, author: { userId } });

it("hides a blocked member's rows until the block is undone", () => {
  const { result } = renderHook(() => useHiddenByMe());

  act(() => result.current.onBlocked("ann"));
  expect(isHiddenHere(row("1", "ann"), result.current.hidden)).toBe(true);
  expect(isHiddenHere(row("2", "bob"), result.current.hidden)).toBe(false);

  act(() => result.current.onUnblocked("ann"));
  expect(isHiddenHere(row("1", "ann"), result.current.hidden)).toBe(false);
});

it("hides a reported row and leaves its author's others", () => {
  const { result } = renderHook(() => useHiddenByMe());

  act(() => result.current.onReported("1"));
  expect(isHiddenHere(row("1", "ann"), result.current.hidden)).toBe(true);
  expect(isHiddenHere(row("2", "ann"), result.current.hidden)).toBe(false);
});

it("answers the same object while nothing changes", () => {
  const { result, rerender } = renderHook(() => useHiddenByMe());
  const first = result.current;
  rerender();
  expect(result.current).toBe(first);
});
