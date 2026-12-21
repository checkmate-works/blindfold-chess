import { act, renderHook, waitFor } from "@testing-library/react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { describe, expect, it } from "vitest";

import { useTrainingBoardSettings } from "./useTrainingBoardSettings";

const KEY = "COORDINATE_QUIZ_TRAINING_BOARD";

describe("useTrainingBoardSettings", () => {
  it("starts with the starting position hidden", async () => {
    const { result } = renderHook(() => useTrainingBoardSettings());

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.settings.showStartingPosition).toBe(false);
  });

  it("loads the choice stored on this device", async () => {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({ showStartingPosition: true }),
    );

    const { result } = renderHook(() => useTrainingBoardSettings());

    await waitFor(() =>
      expect(result.current.settings.showStartingPosition).toBe(true),
    );
  });

  it("stores a change under its own key, apart from the setup settings", async () => {
    const { result } = renderHook(() => useTrainingBoardSettings());
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    await act(async () => {
      result.current.updateSettings({ showStartingPosition: true });
    });

    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      KEY,
      JSON.stringify({ showStartingPosition: true }),
    );
    expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(
      "COORDINATE_QUIZ_SETTINGS",
      expect.anything(),
    );
  });
});
