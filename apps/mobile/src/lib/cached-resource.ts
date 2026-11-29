import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";

/**
 * What a screen holding a cached server read can draw:
 *
 * - `loading` — nothing is known yet: no copy from an earlier read, and the
 *   request has not answered. Draw a skeleton the size of the content.
 * - `ready` — `value` is the last good answer, either from this request or
 *   from an earlier one (memory, or the device's copy while it refreshes).
 * - `failed` — the request failed and there was nothing earlier to show.
 */
export type CachedResource<T> =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly value: T }
  | { readonly status: "failed" };

/** The last good answer per key, for screens mounted again in this run. */
const memory = new Map<string, unknown>();

/**
 * Where the device's copy is stored. The version is part of the key so that
 * a copy written in an older shape is never read as the new one: bump it
 * when the cached type changes.
 */
const storageKey = (key: string) => `CACHED_RESOURCE_V1:${key}`;

/**
 * Reads the device's copy of `key`, or undefined when there is none or it
 * is not a `T` (`isValue`; storage is not trusted to hold what was written).
 */
export async function readCachedResource<T>(
  key: string,
  isValue: (v: unknown) => v is T,
): Promise<T | undefined> {
  const stored = await AsyncStorage.getItem(storageKey(key)).catch(() => null);
  if (stored === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    return isValue(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Forgets every copy held in memory. Tests only. */
export function resetCachedResourcesForTests(): void {
  memory.clear();
}

/**
 * A public server read that is shown at once from its last good answer and
 * refreshed behind it: stale-while-revalidate, the way native apps keep a
 * feed on screen across launches.
 *
 * @description
 * The first frame takes the copy held in memory (a screen mounted again in
 * the same run), and failing that the device's copy as soon as it is read,
 * so a returning player sees the last content where it will stay instead
 * of an empty space that content later pushes into. Only the very first
 * launch, or a cleared device, shows `loading`.
 *
 * The request runs whenever the screen comes into focus. A good answer
 * replaces what is shown and is written to memory and the device. A failed
 * one keeps what is shown, and reports `failed` only when there was nothing
 * to keep.
 *
 * Only for public, per-device content (the day's puzzle, announcements).
 * Nothing tied to an account belongs here: the copy outlives a sign-out.
 *
 * @param key Names the content, including whatever changes it (the
 *   language). Content under another key is never shown under this one.
 * @param fetchValue The request. Never rejects; "failed" for any failure.
 * @param isValue Checks the device's copy before it is shown.
 * @returns The state to draw, and `reload` (pull to refresh), which
 *   resolves once the request has answered.
 */
export function useCachedResource<T>(
  key: string,
  fetchValue: () => Promise<T | "failed">,
  isValue: (v: unknown) => v is T,
): { state: CachedResource<T>; reload: () => Promise<void> } {
  const initial = (): CachedResource<T> =>
    memory.has(key)
      ? { status: "ready", value: memory.get(key) as T }
      : { status: "loading" };
  const [state, setState] = useState<{
    key: string;
    value: CachedResource<T>;
  }>(() => ({ key, value: initial() }));
  // A new key (the language changed) starts over from what is known for it.
  const current = state.key === key ? state.value : initial();
  if (state.key !== key) setState({ key, value: current });

  // The latest props, for callbacks that must not re-run on every render.
  const latest = useRef({ key, fetchValue, isValue });
  latest.current = { key, fetchValue, isValue };

  // The device's copy, when memory had none. It never replaces an answer
  // that arrived first.
  useEffect(() => {
    if (memory.has(key)) return;
    let active = true;
    void readCachedResource(key, latest.current.isValue).then((stored) => {
      if (!active || stored === undefined || memory.has(key)) return;
      memory.set(key, stored);
      setState((prev) =>
        prev.key === key && prev.value.status !== "ready"
          ? { key, value: { status: "ready", value: stored } }
          : prev,
      );
    });
    return () => {
      active = false;
    };
  }, [key]);

  const load = useCallback(async (isActive: () => boolean) => {
    const { key: requested, fetchValue: request } = latest.current;
    const result = await request();
    if (result !== "failed") {
      memory.set(requested, result);
      void AsyncStorage.setItem(
        storageKey(requested),
        JSON.stringify(result),
      ).catch(() => undefined);
    }
    if (!isActive() || latest.current.key !== requested) return;
    setState((prev) => {
      if (prev.key !== requested) return prev;
      if (result !== "failed") {
        return { key: requested, value: { status: "ready", value: result } };
      }
      // A failed refresh keeps the content already shown.
      return prev.value.status === "ready"
        ? prev
        : { key: requested, value: { status: "failed" } };
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load(() => active);
      return () => {
        active = false;
      };
      // `key` re-runs the request when the content it names changes.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, key]),
  );

  const reload = useCallback(() => load(() => true), [load]);

  return { state: current, reload };
}
