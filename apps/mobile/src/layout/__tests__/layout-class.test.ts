import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { REGULAR_MIN_WIDTH, layoutClassFor, useLayoutClass } from "..";

const windowSize = vi.hoisted(() => ({
  width: 390,
  height: 844,
  fontScale: 1,
}));

vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ ...windowSize }),
}));

beforeEach(() => {
  Object.assign(windowSize, { width: 390, height: 844, fontScale: 1 });
});

describe("layoutClassFor", () => {
  it("is compact one point below the boundary", () => {
    expect(layoutClassFor(599)).toBe("compact");
  });

  it("is regular at exactly the boundary", () => {
    expect(REGULAR_MIN_WIDTH).toBe(600);
    expect(layoutClassFor(600)).toBe("regular");
  });
});

describe("useLayoutClass", () => {
  it("follows the window through a rotation and a split", () => {
    const { result, rerender } = renderHook(() => useLayoutClass());
    expect(result.current).toBe("compact");

    // An iPad in full screen.
    Object.assign(windowSize, { width: 820, height: 1180 });
    rerender();
    expect(result.current).toBe("regular");

    // The same iPad showing the app on the narrow side of a Split View.
    Object.assign(windowSize, { width: 320, height: 1180 });
    rerender();
    expect(result.current).toBe("compact");
  });
});
