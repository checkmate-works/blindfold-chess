import { type ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { SpeechEvents, SpeechRecognizer } from "./speech-recognizer";
import { VOICE_PRACTICE_TARGETS } from "./help-examples";
import { VoicePractice, VoicePracticeSheet } from "./VoicePracticeSheet";

const native = vi.hoisted(
  () =>
    ({
      listen: vi.fn((_options, _events: SpeechEvents) => () => {}),
      abort: vi.fn(),
      pendingRelease: () => undefined,
      requestMicrophonePermission: async () => ({
        granted: true,
        canAskAgain: true,
      }),
      hasOnDeviceModel: async () => true,
      downloadOnDeviceModel: () => {},
      supportsOnDeviceRecognition: () => true,
    }) satisfies SpeechRecognizer,
);
vi.mock("./speech-recognizer", () => ({ getSpeechRecognizer: () => native }));
vi.mock("../../lib/haptics", () => ({ microphoneReadyHaptics: vi.fn() }));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));
vi.mock("expo-linking", () => ({ openSettings: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, vars?: { heard?: string; move?: string }) =>
      vars?.heard ?? vars?.move ?? key,
  }),
}));
vi.mock("react-native", () => ({
  StyleSheet: { create: (s: unknown) => s },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Text: "span",
}));
vi.mock("../../theme", () => ({
  monoFont: "mono",
  spacing: {},
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../components/BottomSheet", () => ({
  BottomSheet: ({ children }: { children: ReactNode }) => children,
}));
// The pager is reduced to the card shown and two buttons that move by one;
// the cards' turning, the done marks and the buttons' look are the pager's
// own, tested beside it. `solved` is written out so a test can read it.
vi.mock("../help/MovePracticePager", () => ({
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
vi.mock("../../components/Button", () => ({
  Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button onClick={onPress}>{title}</button>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const press = async (key: string) =>
  act(async () => {
    fireEvent.click(screen.getByText("voiceInput." + key));
  });
const turn = async (direction: "previous" | "next") =>
  act(async () => {
    fireEvent.click(screen.getByText(direction));
  });
/** Delivers a final transcript to the `n`th listening session. */
const say = (n: number, words: string) =>
  act(() => native.listen.mock.calls[n][1].onTranscripts([words], true));

it("practices on demand, preserves the transcript, and discards late results on another card and on close", async () => {
  const close = vi.fn();
  const view = render(<VoicePracticeSheet visible onClose={close} />);
  expect(native.listen).not.toHaveBeenCalled();
  await press("practiceStart");
  say(0, "Night F3");
  expect(screen.getByText("Night F3")).toBeTruthy();
  expect(screen.getByText("voiceInput.matched")).toBeTruthy();
  await press("again");
  say(1, "D4");
  expect(screen.getByText("d4", { selector: "span" })).toBeTruthy();
  await press("again");
  await turn("next");
  say(2, "Knight F3");
  expect(screen.queryByText("Knight F3")).toBeNull();
  expect(screen.getByText("e4")).toBeTruthy();
  await press("practiceStart");
  view.rerender(<VoicePracticeSheet visible={false} onClose={close} />);
  expect(native.abort).toHaveBeenCalledTimes(4);
});

it("starts on the card it is opened on", () => {
  const start = VOICE_PRACTICE_TARGETS.findIndex((e) => e.san === "O-O");
  render(<VoicePractice initialIndex={start} />);
  expect(screen.getByText("O-O")).toBeTruthy();
  expect(screen.getByText("voiceHelp.examples.castleShort")).toBeTruthy();
});

it("hands the moves recognised to the pager, and not a different move", async () => {
  render(<VoicePractice />);
  await press("practiceStart");
  say(0, "D4");
  expect(screen.getByTestId("solved").textContent).toBe("");
  await press("again");
  say(1, "Knight F3");
  expect(screen.getByTestId("solved").textContent).toBe("0");
});

it("clears what was heard on another card, and keeps what was solved on coming back", async () => {
  render(<VoicePractice />);
  await press("practiceStart");
  say(0, "Knight F3");
  expect(screen.getByText("voiceInput.matched")).toBeTruthy();
  await turn("next");
  expect(screen.queryByText("voiceInput.matched")).toBeNull();
  expect(screen.queryByText("Knight F3")).toBeNull();
  expect(screen.getByText("voiceInput.practiceStart")).toBeTruthy();
  await turn("previous");
  expect(screen.getByText("Nf3")).toBeTruthy();
  expect(screen.queryByText("voiceInput.matched")).toBeNull();
  expect(screen.getByTestId("solved").textContent).toBe("0");
});

it("stops the microphone when the card turns while it listens", async () => {
  render(<VoicePractice />);
  await press("practiceStart");
  expect(native.listen).toHaveBeenCalledTimes(1);
  expect(native.abort).not.toHaveBeenCalled();
  await turn("next");
  expect(native.abort).toHaveBeenCalledTimes(1);
  expect(screen.getByText("voiceInput.practiceStart")).toBeTruthy();
});
