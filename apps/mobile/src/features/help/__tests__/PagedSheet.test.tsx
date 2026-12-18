import {
  useEffect,
  useImperativeHandle,
  type ReactNode,
  type Ref,
} from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SheetFrame } from "../../../components/sheet-frame";
import { PagedSheet, type SheetPage } from "../PagedSheet";
import { useFrameLoop } from "../use-frame-loop";

// The iPad's form card. No window size is mocked: the pages take the
// sheet's width, which can be narrower than the window.
const SHEET_WIDTH = 580;
let sheetWidth = SHEET_WIDTH;

// What the sheet reports once laid out; a test may change the placement.
let reportedFrame: SheetFrame;

type ScrollEvent = { nativeEvent: { contentOffset: { x: number } } };

// The pager's `scrollTo` answers with the scroll event a real one would
// send, and `swipeTo` sends the same event a finger would, so a test turns
// the page either way and the sheet cannot tell them apart.
let sendScroll: ((event: ScrollEvent) => void) | undefined;
const swipeTo = (page: number) =>
  act(() =>
    sendScroll?.({
      nativeEvent: { contentOffset: { x: page * SHEET_WIDTH } },
    }),
  );

// Every `scrollTo` the pager was asked for, in order.
const scrolledTo: number[] = [];

vi.mock("react-native", () => ({
  AccessibilityInfo: { sendAccessibilityEvent: vi.fn() },
  View: ({
    children,
    testID,
    accessibilityElementsHidden,
    style,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityElementsHidden?: boolean;
    style?: unknown;
  }) => {
    // The width the style array ends up with, as React Native flattens it.
    const { width } = Object.assign({}, ...[style].flat()) as {
      width?: number;
    };
    return (
      <div
        data-testid={testID}
        data-width={width}
        aria-hidden={accessibilityElementsHidden}
      >
        {children}
      </div>
    );
  },
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  ScrollView: ({
    children,
    onScroll,
    contentOffset,
    testID,
    ref,
  }: {
    children?: ReactNode;
    onScroll: (event: ScrollEvent) => void;
    contentOffset?: { x: number };
    testID?: string;
    ref: Ref<{ scrollTo: (to: { x: number }) => void }>;
  }) => {
    sendScroll = onScroll;
    useImperativeHandle(ref, () => ({
      scrollTo: ({ x }) => {
        scrolledTo.push(x);
        onScroll({ nativeEvent: { contentOffset: { x } } });
      },
    }));
    return (
      <div data-testid={testID} data-offset={contentOffset?.x}>
        {children}
      </div>
    );
  },
  Pressable: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode;
    onPress: () => void;
    testID?: string;
  }) => (
    <button onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("lucide-react-native", () => ({ ChevronLeft: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
const spotlight = vi.hoisted(() => vi.fn());
vi.mock("../spotlight", () => ({ useSpotlightRequest: spotlight }));
vi.mock("../../../components/BottomSheet", () => ({
  useSheetWidth: () => sheetWidth,
  BottomSheet: ({
    visible,
    children,
    footer,
    onFrame,
  }: {
    visible: boolean;
    children: ReactNode;
    footer: ReactNode;
    onFrame: (frame: SheetFrame) => void;
  }) => {
    // The frame a laid-out sheet reports, which the spotlight waits for.
    useEffect(() => onFrame(reportedFrame), [onFrame]);
    return visible ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null;
  },
}));
vi.mock("../../../components/PageDots", () => ({
  PageDots: ({ count, index }: { count: number; index: number }) => (
    <div data-testid="dots">{`${index + 1}/${count}`}</div>
  ),
}));
vi.mock("../../../components/Button", () => ({
  Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button onClick={onPress}>{title}</button>
  ),
}));

beforeEach(() => {
  sheetWidth = SHEET_WIDTH;
  reportedFrame = { width: SHEET_WIDTH, height: 400, placement: "bottom" };
  scrolledTo.length = 0;
});

afterEach(() => {
  cleanup();
  spotlight.mockClear();
  vi.useRealTimers();
});

/** A picture that shows which frame of its loop it is on. */
function Ticker({ name }: { name: string }) {
  const frame = useFrameLoop([1000, 1000, 1000]);
  return <span>{`${name} frame ${frame}`}</span>;
}

const pages: readonly SheetPage[] = [
  { key: "a", title: "A", body: "a", spotlight: "first" },
  { key: "b", title: "B", body: "b", visual: <Ticker name="b" /> },
  { key: "c", title: "C", body: "c", spotlight: "third" },
];

const dots = () => screen.getByTestId("dots").textContent;
const shown = (page: number) =>
  screen.getByTestId(`help-sheet-page-${page}`).getAttribute("aria-hidden") ===
  "false";
const click = (key: string) =>
  fireEvent.click(screen.getByRole("button", { name: `common.${key}` }));
const lastSpotlight = () => spotlight.mock.calls.at(-1)?.[0];

describe("help sheet", () => {
  it("turns the page with a sideways swipe, as its dots promise", () => {
    render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    expect(dots()).toBe("1/3");
    swipeTo(1);
    expect(dots()).toBe("2/3");
    expect(shown(1)).toBe(true);
    expect(shown(0)).toBe(false);
    swipeTo(2);
    expect(dots()).toBe("3/3");
    expect(
      screen.queryByRole("button", { name: "common.close" }),
    ).not.toBeNull();
  });

  it("turns the page with Previous and Next too", () => {
    render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    click("next");
    expect(dots()).toBe("2/3");
    click("previous");
    expect(dots()).toBe("1/3");
  });

  it("points the spotlight at the page a swipe lands on", () => {
    render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    expect(lastSpotlight()).toEqual({
      targetId: "first",
      sheetContentHeight: 400,
      sheetPlacement: "bottom",
    });
    swipeTo(1);
    expect(lastSpotlight()).toBeNull();
    swipeTo(2);
    expect(lastSpotlight()).toEqual({
      targetId: "third",
      sheetContentHeight: 400,
      sheetPlacement: "bottom",
    });
  });

  it("tells the spotlight when the sheet is the centred card", () => {
    reportedFrame = { width: SHEET_WIDTH, height: 235, placement: "centred" };
    render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    expect(lastSpotlight()).toEqual({
      targetId: "first",
      sheetContentHeight: 235,
      sheetPlacement: "centred",
    });
  });

  it("lays every page out at the sheet's width and turns by it", () => {
    render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    for (const page of [0, 1, 2]) {
      expect(screen.getByTestId(`help-sheet-page-${page}`).dataset.width).toBe(
        String(SHEET_WIDTH),
      );
    }
    scrolledTo.length = 0;
    click("next");
    expect(scrolledTo).toEqual([SHEET_WIDTH]);
    expect(dots()).toBe("2/3");
  });

  it("puts the pager back on the page shown when the sheet's width changes", () => {
    const view = render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    click("next");
    scrolledTo.length = 0;
    sheetWidth = 640;
    view.rerender(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    expect(scrolledTo).toEqual([640]);
    expect(dots()).toBe("2/3");
  });

  it("keeps the pages it does not show away from the screen reader", () => {
    render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    expect([shown(0), shown(1), shown(2)]).toEqual([true, false, false]);
  });

  it("runs a moving picture only on its own page, from its first frame", () => {
    vi.useFakeTimers();
    render(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
    act(() => vi.advanceTimersByTime(2500));
    expect(screen.getByText("b frame 0")).not.toBeNull();
    swipeTo(1);
    act(() => vi.advanceTimersByTime(1500));
    expect(screen.getByText("b frame 1")).not.toBeNull();
    swipeTo(2);
    expect(screen.getByText("b frame 0")).not.toBeNull();
  });

  it("opens on the page asked for", () => {
    render(
      <PagedSheet pages={pages} initialIndex={1} visible onClose={vi.fn()} />,
    );
    expect(dots()).toBe("2/3");
    expect(shown(1)).toBe(true);
  });

  describe("with a detail", () => {
    const practice = (onBack?: () => void) => ({
      title: "Practice",
      content: <span>practice card</span>,
      onBack,
    });

    it("draws Back to the help above the detail and calls onBack when pressed", () => {
      const onBack = vi.fn();
      render(
        <PagedSheet
          pages={pages}
          detail={practice(onBack)}
          visible
          onClose={vi.fn()}
        />,
      );
      expect(screen.getByText("practice card")).not.toBeNull();
      const back = screen.getByTestId("help-sheet-back");
      expect(back.textContent).toBe("common.backToHelp");
      fireEvent.click(back);
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it("draws no back row for a detail without onBack", () => {
      render(
        <PagedSheet
          pages={pages}
          detail={practice()}
          visible
          onClose={vi.fn()}
        />,
      );
      expect(screen.queryByTestId("help-sheet-back")).toBeNull();
    });

    it("hides the pages, the dots and the page buttons while the detail is up", () => {
      render(
        <PagedSheet
          pages={pages}
          detail={practice(vi.fn())}
          visible
          onClose={vi.fn()}
        />,
      );
      expect(screen.queryByTestId("help-sheet-pager")).toBeNull();
      expect(screen.queryByTestId("dots")).toBeNull();
      expect(screen.queryByRole("button", { name: "common.next" })).toBeNull();
    });

    it("comes back from the detail on the page the player left", () => {
      const view = render(
        <PagedSheet pages={pages} visible onClose={vi.fn()} />,
      );
      swipeTo(1);
      view.rerender(
        <PagedSheet
          pages={pages}
          detail={practice(vi.fn())}
          visible
          onClose={vi.fn()}
        />,
      );
      view.rerender(<PagedSheet pages={pages} visible onClose={vi.fn()} />);
      expect(dots()).toBe("2/3");
      expect(shown(1)).toBe(true);
      expect(screen.getByTestId("help-sheet-pager").dataset.offset).toBe(
        String(SHEET_WIDTH),
      );
    });
  });
});
