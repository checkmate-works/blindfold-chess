import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const appearance = vi.hoisted(() => ({ setColorScheme: vi.fn() }));

vi.mock("react-native", () => ({ Appearance: appearance }));

import {
  getAppearancePreference,
  loadAppearancePreference,
  resetAppearanceForTests,
  resolveIsDark,
  setAppearancePreference,
  useAppearancePreference,
} from "./appearance";

beforeEach(async () => {
  resetAppearanceForTests();
  appearance.setColorScheme.mockReset();
  await AsyncStorage.clear();
});

describe("the appearance setting", () => {
  it("follows the system by default", async () => {
    await loadAppearancePreference();
    expect(getAppearancePreference()).toBe("system");
    expect(appearance.setColorScheme).toHaveBeenLastCalledWith("auto");
  });

  it("is kept on the device and read back at the next launch", async () => {
    setAppearancePreference("dark");
    resetAppearanceForTests();
    await loadAppearancePreference();
    expect(getAppearancePreference()).toBe("dark");
    expect(appearance.setColorScheme).toHaveBeenLastCalledWith("dark");
  });

  it("hands a forced scheme to the OS, and 'auto' for system", () => {
    setAppearancePreference("light");
    expect(appearance.setColorScheme).toHaveBeenLastCalledWith("light");
    setAppearancePreference("system");
    expect(appearance.setColorScheme).toHaveBeenLastCalledWith("auto");
  });

  it("falls back to system on an unknown or unreadable stored value", async () => {
    await AsyncStorage.setItem("APPEARANCE_PREFERENCE", "sepia");
    await loadAppearancePreference();
    expect(getAppearancePreference()).toBe("system");

    vi.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error("io"));
    await loadAppearancePreference();
    expect(getAppearancePreference()).toBe("system");
  });

  it("still changes when the OS refuses the override", () => {
    appearance.setColorScheme.mockImplementationOnce(() => {
      throw new Error("unsupported");
    });
    expect(() => setAppearancePreference("dark")).not.toThrow();
    expect(getAppearancePreference()).toBe("dark");
  });

  it("re-renders its readers when it changes", () => {
    const { result } = renderHook(() => useAppearancePreference());
    expect(result.current).toBe("system");
    act(() => setAppearancePreference("dark"));
    expect(result.current).toBe("dark");
  });
});

describe("resolveIsDark", () => {
  it.each([
    ["system", "dark", true],
    ["system", "light", false],
    ["system", null, false],
    ["light", "dark", false],
    ["dark", "light", true],
  ] as const)("%s under an OS in %s → %s", (preference, scheme, dark) => {
    expect(resolveIsDark(preference, scheme)).toBe(dark);
  });
});
