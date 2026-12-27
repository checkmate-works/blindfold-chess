import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useSheetTarget } from "./use-sheet-target";

type Target = { readonly id: string };
const A: Target = { id: "a" };
const B: Target = { id: "b" };

function open(initial: Target | null) {
  const onOpen = vi.fn();
  const hook = renderHook(
    ({ target }: { target: Target | null }) => useSheetTarget(target, onOpen),
    { initialProps: { target: initial } },
  );
  return { ...hook, onOpen };
}

it("keeps the last target while the sheet closes", () => {
  const { result, rerender, onOpen } = open(null);
  expect(result.current[0]).toBeNull();
  rerender({ target: A });
  expect(result.current[0]).toBe(A);
  rerender({ target: null });
  expect(result.current[0]).toBe(A);
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it("starts over for each opening, the same target included", () => {
  const { result, rerender, onOpen } = open(null);
  for (const target of [A, null, A, null, B]) rerender({ target });
  expect(result.current[0]).toBe(B);
  expect(onOpen.mock.calls).toEqual([[A], [A], [B]]);
});

it("lets the sheet replace what it shows until the next opening", () => {
  const { result, rerender } = open(A);
  act(() => result.current[1](B));
  expect(result.current[0]).toBe(B);
  rerender({ target: null });
  expect(result.current[0]).toBe(B);
  rerender({ target: A });
  expect(result.current[0]).toBe(A);
});
