import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react";
import * as Haptics from "expo-haptics";
import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "ios" }));

vi.mock("react-native", () => ({ Platform: platform }));

vi.mock("expo-haptics", () => ({
  impactAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
  selectionAsync: vi.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: vi.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
  AndroidHaptics: {
    Confirm: "confirm",
    Reject: "reject",
    Drag_Start: "drag-start",
  },
}));

import * as hapticsModule from "./haptics";
import {
  answerHaptics,
  isHapticsEnabled,
  loadHapticsPreference,
  microphoneReadyHaptics,
  moveRejectedHaptics,
  opponentMovedHaptics,
  pieceLiftedHaptics,
  resetHapticsForTests,
  setHapticsEnabled,
  useHapticsEnabled,
} from "./haptics";

const LIBRARY_CALLS = [
  "impactAsync",
  "notificationAsync",
  "selectionAsync",
  "performAndroidHapticsAsync",
] as const;

type LibraryCall = (typeof LIBRARY_CALLS)[number];

/**
 * Every exported event function, found by its `…Haptics` name so that a
 * function added to the module is silenced-checked without anyone
 * remembering to list it here.
 */
const eventFunctions = Object.entries(hapticsModule).filter(
  (entry): entry is [string, (flag: boolean) => void] =>
    entry[0].endsWith("Haptics") && typeof entry[1] === "function",
);

const everyEvent = () => {
  for (const [, fire] of eventFunctions) {
    fire(true);
    fire(false);
  }
};

const libraryCalls = () =>
  LIBRARY_CALLS.flatMap((name) =>
    vi.mocked(Haptics[name]).mock.calls.map((args) => [name, ...args]),
  );

/**
 * The table in the module's TSDoc, row for row. `null` is an event that
 * makes no vibration on that platform.
 */
const MAPPING: readonly {
  event: string;
  fire: () => void;
  ios: [LibraryCall, ...unknown[]];
  android: [LibraryCall, ...unknown[]] | null;
}[] = [
  {
    event: "the microphone is ready",
    fire: microphoneReadyHaptics,
    ios: ["impactAsync", "light"],
    android: ["performAndroidHapticsAsync", "confirm"],
  },
  {
    event: "a right answer",
    fire: () => answerHaptics(true),
    ios: ["impactAsync", "light"],
    android: ["performAndroidHapticsAsync", "confirm"],
  },
  {
    event: "a wrong answer",
    fire: () => answerHaptics(false),
    ios: ["notificationAsync", "error"],
    android: ["performAndroidHapticsAsync", "reject"],
  },
  {
    event: "a refused move",
    fire: () => moveRejectedHaptics(),
    ios: ["notificationAsync", "error"],
    android: ["performAndroidHapticsAsync", "reject"],
  },
  {
    event: "the opponent's move",
    fire: () => opponentMovedHaptics(),
    ios: ["impactAsync", "medium"],
    android: null,
  },
  {
    event: "a lifted piece",
    fire: () => pieceLiftedHaptics(),
    ios: ["selectionAsync"],
    android: ["performAndroidHapticsAsync", "drag-start"],
  },
];

beforeEach(() => {
  resetHapticsForTests();
  platform.OS = "ios";
});

describe("what each event feels like", () => {
  it("covers every exported event function", () => {
    expect(eventFunctions.map(([name]) => name).sort()).toEqual([
      "answerHaptics",
      "microphoneReadyHaptics",
      "moveRejectedHaptics",
      "opponentMovedHaptics",
      "pieceLiftedHaptics",
    ]);
  });

  describe.each(["ios", "android"] as const)("on %s", (os) => {
    it.each(MAPPING)("$event", (row) => {
      platform.OS = os;
      row.fire();
      const expected = row[os];
      expect(libraryCalls()).toEqual(expected === null ? [] : [expected]);
    });
  });

  it("never plays the success notification on iOS", () => {
    everyEvent();
    expect(Haptics.notificationAsync).not.toHaveBeenCalledWith("success");
  });

  it("plays only the system feedback constants on Android", () => {
    platform.OS = "android";
    everyEvent();
    expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });
});

describe("a vibration that cannot be played", () => {
  // Asserted on the promise itself rather than by listening for an
  // unhandled rejection: the mock records how each returned promise
  // settles, which attaches a handler of its own and would hide a missing
  // one in the module.
  it.each(["ios", "android"] as const)(
    "has its failure handled on %s",
    (os) => {
      platform.OS = os;
      const handlers: ReturnType<typeof vi.fn>[] = [];
      const failed = () => {
        const promise = Promise.reject(new Error("not supported"));
        const handler = vi.spyOn(promise, "catch");
        handlers.push(handler);
        return promise;
      };
      for (const name of LIBRARY_CALLS) {
        vi.mocked(Haptics[name]).mockImplementation(failed);
      }
      try {
        expect(everyEvent).not.toThrow();
        expect(handlers.length).toBeGreaterThan(0);
        for (const handler of handlers) {
          expect(handler).toHaveBeenCalledTimes(1);
        }
      } finally {
        for (const name of LIBRARY_CALLS) {
          vi.mocked(Haptics[name]).mockImplementation(() => Promise.resolve());
        }
      }
    },
  );
});

describe("the on/off switch", () => {
  it("is on by default", async () => {
    await loadHapticsPreference();
    expect(isHapticsEnabled()).toBe(true);
  });

  it.each(["ios", "android"] as const)(
    "silences every event once turned off on %s",
    (os) => {
      platform.OS = os;
      setHapticsEnabled(false);
      everyEvent();
      expect(libraryCalls()).toEqual([]);
    },
  );

  it("is kept on the device and read back at the next launch", async () => {
    setHapticsEnabled(false);
    resetHapticsForTests();
    await loadHapticsPreference();
    expect(isHapticsEnabled()).toBe(false);

    setHapticsEnabled(true);
    resetHapticsForTests();
    await loadHapticsPreference();
    expect(isHapticsEnabled()).toBe(true);
  });

  it("stays on when the stored value cannot be read", async () => {
    vi.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error("io"));
    await loadHapticsPreference();
    expect(isHapticsEnabled()).toBe(true);
  });

  it("re-renders the settings row when it changes", () => {
    const { result } = renderHook(() => useHapticsEnabled());
    expect(result.current).toBe(true);
    act(() => setHapticsEnabled(false));
    expect(result.current).toBe(false);
  });
});
