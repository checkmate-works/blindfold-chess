import { useEffect, useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VoiceAvailability } from "../voice-input/voice-availability";
import type { InputDockMode } from "./input-dock-mode";
import { useDockVoiceFallback } from "./use-dock-voice-fallback";

/** Stands in for the availability store: a retry makes voice available. */
const store = vi.hoisted(() => ({
  setAvailability: null as null | ((a: VoiceAvailability) => void),
}));
const retryVoice = vi.hoisted(() =>
  vi.fn(() => store.setAvailability?.({ kind: "available" })),
);
vi.mock("../voice-input/voice-availability", () => ({ retryVoice }));

const AVAILABLE: VoiceAvailability = { kind: "available" };
const ABSENT: VoiceAvailability = { kind: "absent" };
const NO_MICROPHONE: VoiceAvailability = {
  kind: "unavailable",
  reason: "no-microphone",
  retryable: false,
};
const LEARNED: VoiceAvailability = {
  kind: "unavailable",
  reason: "no-recognition",
  retryable: true,
};

/**
 * The game screen around the hook: the remembered panel is kept in state
 * as `useInputDockMode` keeps it, and `storeMode` is a new function on
 * every render, as it may be there.
 */
function setup({
  stored = "keys",
  availability = AVAILABLE,
  loaded = true,
}: {
  stored?: InputDockMode;
  availability?: VoiceAvailability;
  loaded?: boolean;
} = {}) {
  const stores = vi.fn<(mode: InputDockMode) => void>();
  const hook = renderHook(
    ({ loaded }: { loaded: boolean }) => {
      const [storedMode, setStoredMode] = useState(stored);
      const [current, setAvailability] = useState(availability);
      useEffect(() => {
        store.setAvailability = setAvailability;
      }, []);
      const fallback = useDockVoiceFallback({
        loaded,
        storedMode,
        storeMode: (mode) => {
          stores(mode);
          setStoredMode(mode);
        },
        availability: current,
      });
      return { ...fallback, storedMode, setAvailability };
    },
    { initialProps: { loaded } },
  );
  return { ...hook, stores };
}

beforeEach(() => {
  retryVoice.mockClear();
  store.setAvailability = null;
});

describe("useDockVoiceFallback", () => {
  it("passes the remembered panel through while voice is available", () => {
    const { result, stores } = setup({ stored: "voice" });
    expect(result.current.mode).toBe("voice");
    expect(result.current.retry).toBeUndefined();
    act(() => result.current.changeMode("closed"));
    expect(stores).toHaveBeenCalledWith("closed");
    expect(result.current.mode).toBe("closed");
  });

  it("passes the remembered panel through in a build without voice", () => {
    const { result, stores } = setup({ stored: "keys", availability: ABSENT });
    expect(result.current.mode).toBe("keys");
    expect(stores).not.toHaveBeenCalled();
  });

  it("puts the keypad back as the remembered panel once voice turns out unavailable, showing why once", () => {
    const { result, stores } = setup({ stored: "voice" });
    act(() => result.current.setAvailability(NO_MICROPHONE));
    expect(stores).toHaveBeenCalledExactlyOnceWith("keys");
    expect(result.current.storedMode).toBe("keys");
    expect(result.current.mode).toBe("voice");

    act(() => result.current.changeMode("keys"));
    expect(result.current.mode).toBe("keys");
  });

  it("puts the keypad back when the remembered voice panel is read where voice is unavailable", () => {
    const { result, stores, rerender } = setup({
      stored: "voice",
      availability: NO_MICROPHONE,
      loaded: false,
    });
    expect(stores).not.toHaveBeenCalled();
    rerender({ loaded: true });
    expect(stores).toHaveBeenCalledExactlyOnceWith("keys");
    expect(result.current.mode).toBe("voice");
  });

  it("leaves a remembered keypad alone when voice turns out unavailable", () => {
    const { result, stores } = setup({ stored: "keys" });
    act(() => result.current.setAvailability(NO_MICROPHONE));
    expect(stores).not.toHaveBeenCalled();
    expect(result.current.mode).toBe("keys");
  });

  it("opens the reason from the dimmed microphone without remembering it", () => {
    const { result, stores } = setup({
      stored: "closed",
      availability: NO_MICROPHONE,
    });
    act(() => result.current.changeMode("voice"));
    expect(result.current.mode).toBe("voice");
    expect(stores).not.toHaveBeenCalled();
    expect(result.current.storedMode).toBe("closed");
  });

  it("closes the reason and remembers the keypad or a closed dock chosen from it", () => {
    const { result, stores } = setup({
      stored: "keys",
      availability: NO_MICROPHONE,
    });
    act(() => result.current.changeMode("voice"));
    act(() => result.current.changeMode("closed"));
    expect(stores).toHaveBeenCalledExactlyOnceWith("closed");
    expect(result.current.mode).toBe("closed");
  });

  it("offers no retry for a reason that cannot go away", () => {
    const { result } = setup({ availability: NO_MICROPHONE });
    expect(result.current.retry).toBeUndefined();
  });

  it("retries a learned reason by forgetting it and opening the voice panel, remembered", () => {
    const { result, stores } = setup({ stored: "keys", availability: LEARNED });
    act(() => result.current.changeMode("voice"));
    act(() => result.current.retry?.());
    expect(retryVoice).toHaveBeenCalledOnce();
    expect(stores).toHaveBeenCalledExactlyOnceWith("voice");
    expect(result.current.mode).toBe("voice");
    expect(result.current.retry).toBeUndefined();
  });

  it("falls back once per refusal when a retry is refused again, without looping", () => {
    const { result, stores } = setup({ stored: "voice" });
    act(() => result.current.setAvailability(LEARNED));
    act(() => result.current.retry?.());
    act(() => result.current.setAvailability(LEARNED));
    expect(stores.mock.calls).toEqual([["keys"], ["voice"], ["keys"]]);
    expect(result.current.mode).toBe("voice");
    expect(result.current.storedMode).toBe("keys");
  });

  it("forgets the open reason once voice is available again", () => {
    const { result } = setup({ stored: "keys", availability: NO_MICROPHONE });
    act(() => result.current.changeMode("voice"));
    act(() => result.current.setAvailability(AVAILABLE));
    expect(result.current.mode).toBe("keys");
    act(() => result.current.setAvailability(NO_MICROPHONE));
    expect(result.current.mode).toBe("keys");
  });
});
