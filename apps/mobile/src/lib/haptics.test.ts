import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react";
import * as Haptics from "expo-haptics";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-haptics", () => ({
  impactAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
  selectionAsync: vi.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

import {
  answerHaptics,
  isHapticsEnabled,
  loadHapticsPreference,
  moveRejectedHaptics,
  opponentMovedHaptics,
  pieceLiftedHaptics,
  resetHapticsForTests,
  setHapticsEnabled,
  useHapticsEnabled,
} from "./haptics";

const everyEvent = () => {
  answerHaptics(true);
  answerHaptics(false);
  moveRejectedHaptics();
  opponentMovedHaptics();
  pieceLiftedHaptics();
};

beforeEach(() => {
  resetHapticsForTests();
});

describe("what each event feels like", () => {
  it("taps lightly on a right answer and buzzes an error on a wrong one", () => {
    answerHaptics(true);
    expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();

    answerHaptics(false);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith("error");
  });

  it("gives a refused move the same error as a wrong answer", () => {
    moveRejectedHaptics();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith("error");
  });

  it("taps medium for the opponent's move and a selection tick for a lifted piece", () => {
    opponentMovedHaptics();
    expect(Haptics.impactAsync).toHaveBeenCalledWith("medium");
    pieceLiftedHaptics();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it("never plays the success notification", () => {
    everyEvent();
    expect(Haptics.notificationAsync).not.toHaveBeenCalledWith("success");
  });
});

describe("the on/off switch", () => {
  it("is on by default", async () => {
    await loadHapticsPreference();
    expect(isHapticsEnabled()).toBe(true);
  });

  it("silences every event once turned off", () => {
    setHapticsEnabled(false);
    everyEvent();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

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
