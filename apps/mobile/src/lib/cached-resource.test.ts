import { act, renderHook, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The screen is "focused" once, as it mounts.
vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    useEffect(effect, [effect]),
}));

import {
  resetCachedResourcesForTests,
  useCachedResource,
} from "./cached-resource";

type Value = { n: number };
const isValue = (v: unknown): v is Value =>
  typeof v === "object" && v !== null && typeof (v as Value).n === "number";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  resetCachedResourcesForTests();
});

describe("useCachedResource", () => {
  it("is loading until the first answer, then ready", async () => {
    const answer = deferred<Value | "failed">();
    const { result } = renderHook(() =>
      useCachedResource("k", () => answer.promise, isValue),
    );
    expect(result.current.state.status).toBe("loading");
    await act(async () => answer.resolve({ n: 1 }));
    expect(result.current.state).toEqual({ status: "ready", value: { n: 1 } });
  });

  it("reports failed only when there is nothing to keep", async () => {
    const { result } = renderHook(() =>
      useCachedResource("k", () => Promise.resolve("failed" as const), isValue),
    );
    await waitFor(() => expect(result.current.state.status).toBe("failed"));
  });

  it("opens on the last answer in the same run and keeps it when a refresh fails", async () => {
    const first = renderHook(() =>
      useCachedResource("k", () => Promise.resolve({ n: 1 }), isValue),
    );
    await waitFor(() =>
      expect(first.result.current.state.status).toBe("ready"),
    );
    first.unmount();

    const fetchValue = vi.fn(() => Promise.resolve("failed" as const));
    const second = renderHook(() =>
      useCachedResource<Value>("k", fetchValue, isValue),
    );
    // Ready on the first frame, before the refresh has answered.
    expect(second.result.current.state).toEqual({
      status: "ready",
      value: { n: 1 },
    });
    await waitFor(() => expect(fetchValue).toHaveBeenCalled());
    await act(async () => {});
    expect(second.result.current.state).toEqual({
      status: "ready",
      value: { n: 1 },
    });
  });

  it("opens on the device's copy after a restart, while the refresh is pending", async () => {
    const first = renderHook(() =>
      useCachedResource("k", () => Promise.resolve({ n: 7 }), isValue),
    );
    await waitFor(() =>
      expect(first.result.current.state.status).toBe("ready"),
    );
    first.unmount();
    resetCachedResourcesForTests(); // a new launch: memory is empty

    const pending = deferred<Value | "failed">();
    const second = renderHook(() =>
      useCachedResource("k", () => pending.promise, isValue),
    );
    await waitFor(() =>
      expect(second.result.current.state).toEqual({
        status: "ready",
        value: { n: 7 },
      }),
    );
    await act(async () => pending.resolve({ n: 8 }));
    expect(second.result.current.state).toEqual({
      status: "ready",
      value: { n: 8 },
    });
  });

  it("never shows one key's content under another", async () => {
    const seeded = renderHook(() =>
      useCachedResource("en", () => Promise.resolve({ n: 1 }), isValue),
    );
    await waitFor(() =>
      expect(seeded.result.current.state.status).toBe("ready"),
    );
    seeded.unmount();

    const pending = deferred<Value | "failed">();
    const { result, rerender } = renderHook(
      ({ key }) => useCachedResource(key, () => pending.promise, isValue),
      { initialProps: { key: "en" } },
    );
    expect(result.current.state.status).toBe("ready");
    rerender({ key: "ja" });
    expect(result.current.state.status).toBe("loading");
  });
});
