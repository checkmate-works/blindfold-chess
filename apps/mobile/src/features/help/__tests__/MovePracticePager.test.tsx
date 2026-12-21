import { useImperativeHandle, useState, type ReactNode, type Ref } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";

import { MovePracticePager } from "../MovePracticePager";

// The iPad's form card, narrower than any window the test could mock.
const SHEET_WIDTH = 580;
const COUNT = 11;

type ScrollEvent = { nativeEvent: { contentOffset: { x: number } } };
type ScrollTo = { x: number; animated?: boolean };

// The pager's `scrollTo` answers with the scroll event a real one would
// send, and `swipeTo` sends the same event a finger would, so a test turns
// the card either way and the pager cannot tell them apart.
let sendScroll: ((event: ScrollEvent) => void) | undefined;
const swipeTo = (card: number) =>
  act(() =>
    sendScroll?.({
      nativeEvent: { contentOffset: { x: card * SHEET_WIDTH } },
    }),
  );

// Every `scrollTo` the pager was asked for, in order.
const scrolledTo: ScrollTo[] = [];

const a11y = vi.hoisted(() => ({ sendAccessibilityEvent: vi.fn() }));

vi.mock("react-native", () => ({
  AccessibilityInfo: a11y,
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
  Text: ({
    children,
    testID,
    accessibilityLabel,
    ref,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
    ref?: Ref<HTMLSpanElement>;
  }) => (
    <span ref={ref} data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </span>
  ),
  ScrollView: ({
    children,
    onScroll,
    ref,
  }: {
    children?: ReactNode;
    onScroll: (event: ScrollEvent) => void;
    ref: Ref<{ scrollTo: (to: ScrollTo) => void }>;
  }) => {
    sendScroll = onScroll;
    useImperativeHandle(ref, () => ({
      scrollTo: (to) => {
        scrolledTo.push(to);
        onScroll({ nativeEvent: { contentOffset: { x: to.x } } });
      },
    }));
    return <div>{children}</div>;
  },
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));
vi.mock("../../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  spacing: {},
}));
vi.mock("../../../components/BottomSheet", () => ({
  useSheetWidth: () => SHEET_WIDTH,
}));
vi.mock("../../../components/DoneMark", () => ({
  DoneMark: ({ label }: { label?: string }) => (
    <span data-testid="done-mark">{label}</span>
  ),
}));
vi.mock("../../../components/Button", () => ({
  Button: ({
    title,
    onPress,
    disabled,
    variant,
    testID,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
    variant?: string;
    testID?: string;
  }) => (
    <button
      onClick={onPress}
      disabled={disabled}
      data-variant={variant}
      data-testid={testID}
    >
      {title}
    </button>
  ),
}));

beforeEach(() => {
  scrolledTo.length = 0;
});

afterEach(() => {
  cleanup();
  a11y.sendAccessibilityEvent.mockClear();
});

/** An owner that keeps `current`, as the practices do. */
function Practice({
  start = 0,
  solved = new Set<number>(),
  onChange,
}: {
  start?: number;
  solved?: ReadonlySet<number>;
  onChange?: (index: number) => void;
}) {
  const [current, setCurrent] = useState(start);
  return (
    <MovePracticePager
      count={COUNT}
      current={current}
      onChange={(index) => {
        onChange?.(index);
        setCurrent(index);
      }}
      solved={solved}
      renderCard={(index, { titleRef }) => (
        <Text ref={titleRef}>{`task ${index}`}</Text>
      )}
    />
  );
}

const card = (index: number) => screen.getByTestId(`practice-card-${index}`);
const shown = (index: number) =>
  card(index).getAttribute("aria-hidden") === "false";
const position = () => screen.getByTestId("practice-position");
const previous = () => screen.getByTestId("practice-previous");
const next = () => screen.getByTestId("practice-next");

describe("move practice pager", () => {
  it("moves to the card a sideways swipe lands on", () => {
    const onChange = vi.fn();
    render(<Practice onChange={onChange} />);
    swipeTo(1);
    expect(onChange).toHaveBeenCalledWith(1);
    expect(shown(1)).toBe(true);
    expect(position().textContent).toBe("2 / 11");
  });

  it("moves with Previous and Next too", () => {
    const onChange = vi.fn();
    render(<Practice start={3} onChange={onChange} />);
    fireEvent.click(next());
    expect(onChange).toHaveBeenLastCalledWith(4);
    fireEvent.click(previous());
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(scrolledTo.slice(-2)).toEqual([
      { x: 4 * SHEET_WIDTH, animated: true },
      { x: 3 * SHEET_WIDTH, animated: true },
    ]);
  });

  it("counts the cards in text, read out as a sentence", () => {
    render(<Practice start={2} />);
    expect(position().textContent).toBe("3 / 11");
    expect(position().getAttribute("aria-label")).toBe(
      'movePractice.position {"current":3,"total":11}',
    );
  });

  it("disables Previous on the first card", () => {
    render(<Practice />);
    expect(previous()).toHaveProperty("disabled", true);
    swipeTo(1);
    expect(previous()).toHaveProperty("disabled", false);
  });

  it("turns Next into Start over on the last card, which jumps to the first without the animation", () => {
    const onChange = vi.fn();
    render(<Practice start={COUNT - 1} onChange={onChange} />);
    expect(next().textContent).toBe("movePractice.restart");
    scrolledTo.length = 0;
    fireEvent.click(next());
    expect(scrolledTo).toEqual([{ x: 0, animated: false }]);
    expect(onChange.mock.calls).toEqual([[0]]);
    expect(next().textContent).toBe("movePractice.next");
  });

  it("makes Next the primary button only while the card shown is solved", () => {
    render(<Practice solved={new Set([1])} />);
    expect(next().dataset.variant).toBe("outline");
    swipeTo(1);
    expect(next().dataset.variant).toBe("primary");
    swipeTo(2);
    expect(next().dataset.variant).toBe("outline");
  });

  it("marks every solved card as done, shown or not", () => {
    render(<Practice solved={new Set([0, 4])} />);
    for (const index of [0, 4]) {
      expect(within(card(index)).getByTestId("done-mark").textContent).toBe(
        "movePractice.solved",
      );
    }
    expect(within(card(1)).queryByTestId("done-mark")).toBeNull();
  });

  it("keeps the cards it does not show away from the screen reader", () => {
    render(<Practice start={2} />);
    expect(Array.from({ length: COUNT }, (_, i) => shown(i))).toEqual(
      Array.from({ length: COUNT }, (_, i) => i === 2),
    );
  });

  it("lays every card out at the sheet's width", () => {
    render(<Practice />);
    for (let i = 0; i < COUNT; i++) {
      expect(card(i).dataset.width).toBe(String(SHEET_WIDTH));
    }
  });

  it("moves the screen reader's focus to the new card's first line on a turn, not on mounting", () => {
    render(<Practice />);
    expect(a11y.sendAccessibilityEvent).not.toHaveBeenCalled();
    swipeTo(1);
    expect(a11y.sendAccessibilityEvent).toHaveBeenCalledWith(
      screen.getByText("task 1"),
      "focus",
    );
  });
});
