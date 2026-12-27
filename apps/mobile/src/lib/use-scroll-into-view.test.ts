import { renderHook } from "@testing-library/react";
import type {
  LayoutChangeEvent,
  ScrollViewInstance,
  ViewInstance,
} from "react-native";
import { describe, expect, it, vi } from "vitest";

vi.mock("../theme", () => ({ spacing: { md: 10 } }));

import { useScrollIntoView } from "./use-scroll-into-view";

const CONTENT = {};

/** Where a page 500 high scrolls to for a view at `top`, `height` high. */
function scrolledTo(top: number, height: number) {
  const { result } = renderHook(() => useScrollIntoView());
  const scrollTo = vi.fn();
  result.current.scrollRef.current = {
    scrollTo,
    getInnerViewRef: () => CONTENT,
  } as unknown as ScrollViewInstance;
  result.current.onScrollViewLayout({
    nativeEvent: { layout: { height: 500 } },
  } as LayoutChangeEvent);
  result.current.scrollIntoView({
    measureLayout: (
      relativeTo: unknown,
      done: (x: number, y: number, width: number, height: number) => void,
    ) => {
      expect(relativeTo).toBe(CONTENT);
      done(0, top, 300, height);
    },
  } as unknown as ViewInstance);
  return scrollTo.mock.calls.map(([to]) => (to as { y: number }).y);
}

describe("useScrollIntoView", () => {
  it("scrolls just far enough to show the view's bottom with a margin", () => {
    expect(scrolledTo(900, 100)).toEqual([510]);
  });

  it("shows a view taller than the page from its top", () => {
    expect(scrolledTo(900, 800)).toEqual([890]);
  });

  it("stays at the top for a view already in sight", () => {
    expect(scrolledTo(100, 100)).toEqual([0]);
  });

  it("does nothing without a view or before the page is drawn", () => {
    const { result } = renderHook(() => useScrollIntoView());
    const measureLayout = vi.fn();
    result.current.scrollIntoView(null);
    result.current.scrollIntoView({ measureLayout } as unknown as ViewInstance);
    expect(measureLayout).not.toHaveBeenCalled();
  });
});
