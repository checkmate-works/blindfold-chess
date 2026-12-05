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
import { afterEach, describe, expect, it, vi } from "vitest";

import { PagedSheet, type SheetPage } from "../PagedSheet";
import { useFrameLoop } from "../use-frame-loop";

const WIDTH = 390;

type ScrollEvent = { nativeEvent: { contentOffset: { x: number } } };

// The pager's `scrollTo` answers with the scroll event a real one would
// send, and `swipeTo` sends the same event a finger would, so a test turns
// the page either way and the sheet cannot tell them apart.
let sendScroll: ((event: ScrollEvent) => void) | undefined;
const swipeTo = (page: number) =>
  act(() =>
    sendScroll?.({ nativeEvent: { contentOffset: { x: page * WIDTH } } }),
  );

vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ width: WIDTH, height: 844, fontScale: 1 }),
  AccessibilityInfo: { sendAccessibilityEvent: vi.fn() },
  View: ({
    children,
    testID,
    accessibilityElementsHidden,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityElementsHidden?: boolean;
  }) => (
    <div data-testid={testID} aria-hidden={accessibilityElementsHidden}>
      {children}
    </div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  ScrollView: ({
    children,
    onScroll,
    ref,
  }: {
    children?: ReactNode;
    onScroll: (event: ScrollEvent) => void;
    ref: Ref<{ scrollTo: (to: { x: number }) => void }>;
  }) => {
    sendScroll = onScroll;
    useImperativeHandle(ref, () => ({
      scrollTo: ({ x }) => onScroll({ nativeEvent: { contentOffset: { x } } }),
    }));
    return <div>{children}</div>;
  },
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  fontSize: {},
  fontWeight: {},
  spacing: {},
}));
const spotlight = vi.hoisted(() => vi.fn());
vi.mock("../spotlight", () => ({ useSpotlightRequest: spotlight }));
vi.mock("../../../components/BottomSheet", () => ({
  BottomSheet: ({
    visible,
    children,
    footer,
    onContentHeight,
  }: {
    visible: boolean;
    children: ReactNode;
    footer: ReactNode;
    onContentHeight: (height: number) => void;
  }) => {
    // The height a laid-out sheet reports, which the spotlight waits for.
    useEffect(() => onContentHeight(400), [onContentHeight]);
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
    });
    swipeTo(1);
    expect(lastSpotlight()).toBeNull();
    swipeTo(2);
    expect(lastSpotlight()).toEqual({
      targetId: "third",
      sheetContentHeight: 400,
    });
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
});
