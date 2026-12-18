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
vi.mock("react-native", () => ({
  StyleSheet: { create: (s: unknown) => s },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Text: "span",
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
const goTo = (task: string) => {
  const index = KEYBOARD_PRACTICE_TARGETS.findIndex((e) => e.key === task);
  for (let i = 0; i < index; i++) press("next");
};

it("says a move typed as the game would play it is right, and keeps the keys hidden", () => {
  render(<KeyboardPractice />);
  expect(screen.getByText("keyboardHelp.tasks.piece")).toBeTruthy();
  submit("Nf3");
  expect(screen.getByText("keyboardHelp.practice.matched")).toBeTruthy();
  expect(screen.queryByText("keyboardHelp.practice.answer")).toBeNull();
  expect(screen.queryByText("keyboardHelp.practice.showAnswer")).toBeNull();
  expect(screen.getByText("keyboardHelp.practice.next").dataset.variant).toBe(
    "primary",
  );
});

it("names the candidates and shows the keys when the moving piece is left out", () => {
  render(<KeyboardPractice />);
  goTo("byFile");
  expect(screen.getByText("keyboardHelp.tasks.byFile")).toBeTruthy();
  expect(screen.queryByText("keys Nbd2")).toBeNull();
  submit("Nd2");
  const verdict = screen.getByText(/^keyboardHelp\.practice\.ambiguous /);
  expect(verdict.textContent).toMatch(/Nbd2 \/ Nfd2|Nfd2 \/ Nbd2/);
  expect(screen.getByText("keys Nbd2")).toBeTruthy();
  expect(screen.getByText("keyboardHelp.practice.next").dataset.variant).toBe(
    "outline",
  );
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

it("counts through the tasks with a fresh attempt each, and starts over after the last", () => {
  const count = KEYBOARD_PRACTICE_TARGETS.length;
  expect(count).toBe(11);
  render(<KeyboardPractice />);
  expect(screen.getByText(`1 / ${count}`)).toBeTruthy();
  press("showAnswer");
  press("next");
  expect(screen.getByText(`2 / ${count}`)).toBeTruthy();
  expect(screen.getByText("keyboardHelp.tasks.pawn")).toBeTruthy();
  expect(screen.queryByText("keyboardHelp.practice.answer")).toBeNull();
  for (let i = 2; i < count; i++) press("next");
  expect(screen.getByText(`${count} / ${count}`)).toBeTruthy();
  expect(screen.queryByText("keyboardHelp.practice.next")).toBeNull();
  press("restart");
  expect(screen.getByText(`1 / ${count}`)).toBeTruthy();
  expect(screen.getByText("keyboardHelp.tasks.piece")).toBeTruthy();
});
