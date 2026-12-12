import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutChangeEvent } from "react-native";

import {
  CONTENT_MAX_WIDTH,
  contentColumn,
  contentWidthFor,
  useContentSize,
  useContentWidth,
  useFontScale,
  useMeasuredWidth,
} from "..";

const windowSize = vi.hoisted(() => ({
  width: 390,
  height: 844,
  fontScale: 1,
}));

vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ ...windowSize }),
}));

function layoutEvent(width: number): LayoutChangeEvent {
  return {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 100 } },
  } as LayoutChangeEvent;
}

beforeEach(() => {
  Object.assign(windowSize, { width: 390, height: 844, fontScale: 1 });
});

describe("contentWidthFor", () => {
  it("is the window's width below the cap", () => {
    expect(contentWidthFor(639)).toBe(639);
  });

  it("is the cap at exactly the cap", () => {
    expect(contentWidthFor(640)).toBe(640);
  });

  it("stops at the cap above it", () => {
    expect(contentWidthFor(641)).toBe(CONTENT_MAX_WIDTH);
  });
});

describe("contentColumn", () => {
  it("is full width up to the cap and centred, so it never shrinks to its content", () => {
    expect(contentColumn).toEqual({
      width: "100%",
      maxWidth: 640,
      alignSelf: "center",
    });
  });
});

describe("useContentWidth", () => {
  it("is the whole window on a phone and the cap on a tablet", () => {
    const { result, rerender } = renderHook(() => useContentWidth());
    expect(result.current).toBe(390);

    windowSize.width = 1024;
    rerender();
    expect(result.current).toBe(640);
  });
});

describe("useContentSize", () => {
  it("follows the window when it is resized, split or rotated", () => {
    const { result, rerender } = renderHook(() => useContentSize());
    expect(result.current).toEqual({ width: 390, height: 844 });

    // An iPad rotated to landscape: the width is capped, the height is not.
    Object.assign(windowSize, { width: 1180, height: 820 });
    rerender();
    expect(result.current).toEqual({ width: 640, height: 820 });

    // The same iPad split with another app.
    Object.assign(windowSize, { width: 500, height: 820 });
    rerender();
    expect(result.current).toEqual({ width: 500, height: 820 });
  });
});

describe("useFontScale", () => {
  it("is the system text size multiplier", () => {
    const { result, rerender } = renderHook(() => useFontScale());
    expect(result.current).toBe(1);

    windowSize.fontScale = 1.5;
    rerender();
    expect(result.current).toBe(1.5);
  });
});

describe("useMeasuredWidth", () => {
  it("is the fallback until laid out, then the laid-out width", () => {
    const { result } = renderHook(() => useMeasuredWidth(390));
    expect(result.current.width).toBe(390);

    act(() => result.current.onLayout(layoutEvent(320)));
    expect(result.current.width).toBe(320);

    act(() => result.current.onLayout(layoutEvent(600)));
    expect(result.current.width).toBe(600);
  });
});
