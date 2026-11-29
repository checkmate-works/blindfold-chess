import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const setParams = vi.fn();
let params: Record<string, string | undefined> = {};
vi.mock("expo-router", () => ({
  useRouter: () => ({ setParams }),
  useLocalSearchParams: () => params,
}));

import { useSettingParam } from "./use-setting-param";

const ALLOWED = ["white", "black", "random"] as const;

describe("useSettingParam", () => {
  beforeEach(() => {
    setParams.mockClear();
    params = {};
  });

  it("waits for the saved settings before applying", () => {
    params = { orientation: "white" };
    const apply = vi.fn();
    const { rerender } = renderHook(
      ({ loaded }) => useSettingParam("orientation", ALLOWED, loaded, apply),
      { initialProps: { loaded: false } },
    );
    expect(apply).not.toHaveBeenCalled();

    rerender({ loaded: true });
    expect(apply).toHaveBeenCalledWith("white");
    expect(setParams).toHaveBeenCalledWith({ orientation: undefined });
  });

  it("clears a value it does not accept without applying it", () => {
    params = { orientation: "knight" };
    const apply = vi.fn();
    renderHook(() => useSettingParam("orientation", ALLOWED, true, apply));
    expect(apply).not.toHaveBeenCalled();
    expect(setParams).toHaveBeenCalledWith({ orientation: undefined });
  });

  it("does nothing without the param", () => {
    const apply = vi.fn();
    renderHook(() => useSettingParam("orientation", ALLOWED, true, apply));
    expect(apply).not.toHaveBeenCalled();
    expect(setParams).not.toHaveBeenCalled();
  });
});
