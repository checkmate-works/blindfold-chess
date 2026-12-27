import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { LoadResult } from "./use-fetched-record";
import { useFocusedRead } from "./use-focused-read";

/** Focuses the screen again: runs the effect as a return to it would. */
let refocus: () => void = () => {};
vi.mock("expo-router", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focus, setFocus] = useState(0);
      refocus = () => setFocus((n) => n + 1);
      useEffect(effect, [effect, focus]);
    },
  };
});

type Item = { readonly name: string };
const read = vi.fn<() => Promise<LoadResult<Item>> | null>();
beforeEach(() => read.mockReset());

async function open(request: string | null = "a") {
  const hook = renderHook(
    (props: { request: string | null; refreshKey?: number }) =>
      useFocusedRead(props.request, read, props.refreshKey),
    { initialProps: { request } as { request: string | null } },
  );
  await act(async () => {});
  return hook;
}

it("reads again on every focus and shows the newer answer", async () => {
  read.mockResolvedValueOnce({ name: "first" });
  const { result } = await open();
  expect(result.current.result).toEqual({ name: "first" });
  read.mockResolvedValueOnce({ name: "second" });
  await act(async () => refocus());
  expect(result.current.result).toEqual({ name: "second" });
});

it("keeps what is shown when a later read fails, not when it is gone", async () => {
  read.mockResolvedValueOnce({ name: "first" });
  const { result } = await open();
  read.mockResolvedValueOnce("failed");
  await act(async () => refocus());
  expect(result.current.result).toEqual({ name: "first" });
  read.mockResolvedValueOnce("notFound");
  await act(async () => refocus());
  expect(result.current.result).toBe("notFound");
});

it("says a first read failed, and reads again on reload", async () => {
  read.mockResolvedValueOnce("failed");
  const { result } = await open();
  expect(result.current.result).toBe("failed");
  read.mockResolvedValueOnce({ name: "again" });
  await act(async () => result.current.reload());
  expect(result.current.result).toEqual({ name: "again" });
});

it("never shows one request's answer under another", async () => {
  read.mockResolvedValueOnce({ name: "a" });
  const { result, rerender } = await open();
  read.mockResolvedValueOnce("failed");
  rerender({ request: "b" });
  expect(result.current.result).toBeNull();
  await act(async () => {});
  expect(result.current.result).toBe("failed");
});

it("asks nothing without a request, nor when the read declines", async () => {
  const { result, rerender } = await open(null);
  expect(read).not.toHaveBeenCalled();
  read.mockReturnValueOnce(null);
  rerender({ request: "a" });
  await act(async () => {});
  expect(result.current.result).toBeNull();
});

it("reads again for a new refresh key, the rows staying meanwhile", async () => {
  read.mockResolvedValueOnce({ name: "first" });
  const { result, rerender } = await open();
  read.mockResolvedValueOnce({ name: "second" });
  rerender({ request: "a", refreshKey: 1 } as { request: string });
  expect(result.current.result).toEqual({ name: "first" });
  await act(async () => {});
  expect(result.current.result).toEqual({ name: "second" });
});

it("changes what is shown without asking the server", async () => {
  read.mockResolvedValueOnce({ name: "first" });
  const { result } = await open();
  act(() => result.current.update((item) => ({ name: `${item.name}!` })));
  expect(result.current.result).toEqual({ name: "first!" });
  expect(read).toHaveBeenCalledTimes(1);
});
