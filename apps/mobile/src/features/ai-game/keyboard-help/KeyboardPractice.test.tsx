import { type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { KEYBOARD_PRACTICE_TARGETS } from "./examples";
import { KeyboardPractice } from "./KeyboardPractice";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, string>) =>
      [key, ...Object.values(vars ?? {})].join(" "),
  }),
}));
// `View` keeps only what a test reads: its live region, and the least
// height its style asks for (styles are plain objects here, `StyleSheet`
// passing them through, and arrays are merged left to right).
vi.mock("react-native", () => ({
  StyleSheet: { create: (s: unknown) => s },
  View: ({
    children,
    accessibilityLiveRegion,
    style,
  }: {
    children: ReactNode;
    accessibilityLiveRegion?: string;
    style?: unknown;
  }) => {
    const merged = Object.assign(
      {},
      ...[style].flat(Infinity).filter(Boolean),
    ) as { minHeight?: number };
    return (
      <div
        data-live-region={accessibilityLiveRegion}
        data-min-height={merged.minHeight}
      >
        {children}
      </div>
    );
  },
  Text: "span",
}));
// The verdict's slot is found by the live-region marking the hook returns;
// the iOS announcement itself is tested with the hook.
vi.mock("../../../lib/live-region", () => ({
  useLiveRegion: () => ({ accessibilityLiveRegion: "polite" }),
}));
vi.mock("../../../layout/use-font-scale", () => ({
  useFontScale: () => 1.5,
}));
vi.mock("../../../theme", () => ({
  spacing: {},
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../../components/Button", () => ({
  Button: ({
    title,
    variant,
    onPress,
  }: {
    title: string;
    variant?: string;
    onPress: () => void;
  }) => (
    <button data-variant={variant} onClick={onPress}>
      {title}
    </button>
  ),
}));
// The pager is reduced to the card shown and two buttons that move by one;
// the cards' turning, the done marks and the buttons' look are the pager's
// own, tested beside it. `solved` is written out so a test can read it.
vi.mock("../../help/MovePracticePager", () => ({
  MovePracticePager: ({
    current,
    onChange,
    renderCard,
    solved,
  }: {
    current: number;
    onChange: (index: number) => void;
    renderCard: (
      index: number,
      card: { shown: boolean; titleRef: () => void },
    ) => ReactNode;
    solved: ReadonlySet<number>;
  }) => (
    <>
      <div data-testid="card">
        {renderCard(current, { shown: true, titleRef: () => {} })}
      </div>
      <span data-testid="solved">{[...solved].join(",")}</span>
      <button onClick={() => onChange(current - 1)}>previous</button>
      <button onClick={() => onChange(current + 1)}>next</button>
    </>
  ),
}));
vi.mock("./KeyCaps", () => ({
  KeyCaps: ({ typed }: { typed: string }) => <span>keys {typed}</span>,
}));
// The keypad is reduced to its two callbacks: "submit" sends whatever the
// test put in `typed.value`, "type a key" stands for any key that edits.
const typed = vi.hoisted(() => ({ value: "" }));
vi.mock("../components/ButtonInput", () => ({
  ButtonInput: ({
    onSubmit,
    onEdit,
  }: {
    onSubmit: (move: string) => void;
    onEdit: () => void;
  }) => (
    <>
      <button onClick={() => onSubmit(typed.value)}>submit</button>
      <button onClick={onEdit}>type a key</button>
    </>
  ),
}));

const submit = (move: string) => {
  typed.value = move;
  fireEvent.click(screen.getByText("submit"));
};
const press = (key: string) =>
  fireEvent.click(screen.getByText("keyboardHelp.practice." + key));
const turn = (direction: "previous" | "next") =>
  fireEvent.click(screen.getByText(direction));
const indexOf = (task: string) =>
  KEYBOARD_PRACTICE_TARGETS.findIndex((e) => e.key === task);

it("says a move typed as the game would play it is right, and keeps the keys hidden", () => {
  render(<KeyboardPractice />);
  expect(screen.getByText("keyboardHelp.tasks.piece")).toBeTruthy();
  submit("Nf3");
  expect(screen.getByText("keyboardHelp.practice.matched")).toBeTruthy();
  expect(screen.queryByText("keyboardHelp.practice.answer")).toBeNull();
  expect(screen.queryByText("keyboardHelp.practice.showAnswer")).toBeNull();
});

it("names the candidates and shows the keys when the moving piece is left out", () => {
  render(<KeyboardPractice initialIndex={indexOf("byFile")} />);
  expect(screen.getByText("keyboardHelp.tasks.byFile")).toBeTruthy();
  expect(screen.queryByText("keys Nbd2")).toBeNull();
  submit("Nd2");
  const verdict = screen.getByText(/^keyboardHelp\.practice\.ambiguous /);
  expect(verdict.textContent).toMatch(/Nbd2 \/ Nfd2|Nfd2 \/ Nbd2/);
  expect(screen.getByText("keys Nbd2")).toBeTruthy();
  expect(screen.getByTestId("solved").textContent).toBe("");
});

it("clears only the verdict on an edit, leaving the keys shown for the task", () => {
  render(<KeyboardPractice />);
  submit("Nf4");
  expect(screen.getByText("keyboardHelp.practice.notAMove")).toBeTruthy();
  expect(screen.getByText("keys Nf3")).toBeTruthy();
  fireEvent.click(screen.getByText("type a key"));
  expect(screen.queryByText("keyboardHelp.practice.notAMove")).toBeNull();
  expect(screen.getByText("keys Nf3")).toBeTruthy();
  submit("Nc3");
  expect(screen.getByText("keyboardHelp.practice.otherMove Nc3")).toBeTruthy();
});

it("shows the keys on request and then drops the button", () => {
  render(<KeyboardPractice />);
  press("showAnswer");
  expect(screen.getByText("keyboardHelp.practice.answer")).toBeTruthy();
  expect(screen.getByText("keys Nf3")).toBeTruthy();
  expect(screen.queryByText("keyboardHelp.practice.showAnswer")).toBeNull();
});

it("starts on the task it is opened on", () => {
  render(<KeyboardPractice initialIndex={indexOf("castleShort")} />);
  expect(screen.getByText("keyboardHelp.tasks.castleShort")).toBeTruthy();
  submit("O-O");
  expect(screen.getByText("keyboardHelp.practice.matched")).toBeTruthy();
});

it("hands the tasks answered correctly to the pager", () => {
  expect(KEYBOARD_PRACTICE_TARGETS).toHaveLength(11);
  render(<KeyboardPractice />);
  submit("Nf3");
  expect(screen.getByTestId("solved").textContent).toBe("0");
  turn("next");
  submit("e4");
  expect(screen.getByTestId("solved").textContent).toBe("0,1");
});

it("clears the verdict and the answer on another task, and keeps what was solved on coming back", () => {
  render(<KeyboardPractice />);
  submit("Nf3");
  turn("next");
  expect(screen.getByText("keyboardHelp.tasks.pawn")).toBeTruthy();
  expect(screen.queryByText("keyboardHelp.practice.matched")).toBeNull();
  submit("d4");
  expect(screen.getByText("keys e4")).toBeTruthy();
  turn("next");
  expect(screen.queryByText("keyboardHelp.practice.otherMove d4")).toBeNull();
  expect(screen.queryByText(/^keys /)).toBeNull();
  expect(screen.getByText("keyboardHelp.practice.showAnswer")).toBeTruthy();
  turn("previous");
  expect(screen.queryByText("keys e4")).toBeNull();
  expect(screen.getByText("keyboardHelp.practice.showAnswer")).toBeTruthy();
  turn("previous");
  expect(screen.getByText("keyboardHelp.tasks.piece")).toBeTruthy();
  expect(screen.getByTestId("solved").textContent).toBe("0");
  expect(screen.queryByText("keyboardHelp.practice.showAnswer")).toBeNull();
});

it("keeps one line of room for the verdict before any verdict, at the system text size", () => {
  const { container } = render(<KeyboardPractice />);
  const slot = container.querySelector('[data-live-region="polite"]');
  // One 22pt line at a text size of 1.5.
  expect(slot?.getAttribute("data-min-height")).toBe("33");
  expect(slot?.textContent).toBe("");
  submit("Nf3");
  expect(slot?.textContent).toBe("keyboardHelp.practice.matched");
  expect(slot?.getAttribute("data-min-height")).toBe("33");
});
