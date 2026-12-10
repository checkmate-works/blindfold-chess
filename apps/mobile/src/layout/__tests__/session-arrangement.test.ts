import { createElement } from "react";
import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  PaneContext,
  sessionArrangementFor,
  sessionControlsWidthFor,
  useBoardSizeLimit,
  useContentSize,
  useContentWidth,
  useSessionArrangement,
} from "..";
import type { Pane } from "..";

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

function inPane(pane: Pane) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(PaneContext.Provider, { value: pane }, children);
  };
}

describe("sessionArrangementFor", () => {
  it("stacks on a phone", () => {
    expect(sessionArrangementFor({ width: 390, height: 844 })).toBe("stacked");
  });

  it("stacks on a tablet held upright", () => {
    expect(sessionArrangementFor({ width: 820, height: 1180 })).toBe("stacked");
  });

  it("is side by side on a tablet on its side", () => {
    expect(sessionArrangementFor({ width: 1180, height: 820 })).toBe(
      "sideBySide",
    );
  });

  it("stacks in a compact window even when it is wider than tall", () => {
    expect(sessionArrangementFor({ width: 599, height: 400 })).toBe("stacked");
  });

  it("stacks in a square window: side by side needs more width than height", () => {
    expect(sessionArrangementFor({ width: 700, height: 700 })).toBe("stacked");
    expect(sessionArrangementFor({ width: 701, height: 700 })).toBe(
      "sideBySide",
    );
  });
});

describe("sessionControlsWidthFor", () => {
  it("is two fifths of the window between its limits", () => {
    expect(sessionControlsWidthFor(900)).toBe(360);
  });

  it("is never narrower than the narrowest phone the controls are laid out for", () => {
    expect(sessionControlsWidthFor(640)).toBe(320);
  });

  it("stops at a large phone's width", () => {
    expect(sessionControlsWidthFor(1180)).toBe(420);
    expect(sessionControlsWidthFor(1366)).toBe(420);
  });
});

describe("useSessionArrangement", () => {
  it("divides a landscape tablet between the board and the controls", () => {
    Object.assign(windowSize, { width: 1180, height: 820 });
    const { result } = renderHook(() => useSessionArrangement());
    expect(result.current).toEqual({
      arrangement: "sideBySide",
      controlsWidth: 420,
      boardPaneWidth: 760,
      windowHeight: 820,
    });
  });

  it("follows a rotation", () => {
    Object.assign(windowSize, { width: 820, height: 1180 });
    const { result, rerender } = renderHook(() => useSessionArrangement());
    expect(result.current.arrangement).toBe("stacked");

    Object.assign(windowSize, { width: 1180, height: 820 });
    rerender();
    expect(result.current.arrangement).toBe("sideBySide");
  });
});

describe("inside a pane", () => {
  beforeEach(() => {
    Object.assign(windowSize, { width: 1180, height: 820 });
  });

  it("the content width is the pane's, not the column's", () => {
    const { result } = renderHook(() => useContentWidth(), {
      wrapper: inPane({ width: 420 }),
    });
    expect(result.current).toBe(420);
  });

  it("the content size keeps the window's height", () => {
    const { result } = renderHook(() => useContentSize(), {
      wrapper: inPane({ width: 420 }),
    });
    expect(result.current).toEqual({ width: 420, height: 820 });
  });

  it("a board pane's limit replaces the board's own", () => {
    const { result } = renderHook(() => useBoardSizeLimit(448), {
      wrapper: inPane({ width: 712, boardLimit: 640 }),
    });
    expect(result.current).toBe(640);
  });

  it("a pane without a board limit leaves the board its own", () => {
    const { result } = renderHook(() => useBoardSizeLimit(448), {
      wrapper: inPane({ width: 420 }),
    });
    expect(result.current).toBe(448);
  });
});

describe("outside a pane", () => {
  it("a board keeps its own limit", () => {
    const { result } = renderHook(() => useBoardSizeLimit(448));
    expect(result.current).toBe(448);
  });
});
