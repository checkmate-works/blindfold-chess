import { type ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { SpeechEvents, SpeechRecognizer } from "./speech-recognizer";
import { VOICE_PRACTICE_TARGETS } from "./help-examples";
import * as Linking from "expo-linking";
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
  AccessibilityInfo: { isReduceMotionEnabled: async () => false },
  Pressable: ({
    onPress,
    children,
    disabled,
    accessibilityLabel,
    testID,
  }: {
    onPress?: () => void;
    children: ReactNode;
    disabled: boolean;
    accessibilityLabel?: string;
    testID?: string;
  }) => (
    <button
      disabled={disabled}
      onClick={onPress}
      aria-label={accessibilityLabel}
      data-testid={testID}
    >
      {children}
    </button>
  ),
}));
vi.mock("lucide-react-native", () => ({
  Mic: () => null,
  MicOff: () => null,
  Volume2: () => null,
}));
// The status row is the real one; only the meter's animation is left out.
vi.mock("./ListeningMeter", () => ({
  ListeningMeter: () => <div data-testid="listening-meter" />,
}));
// The react-native mock has no Platform; the announcement is the hook's own
// test, so the row only needs the props it spreads.
vi.mock("../../lib/live-region", () => ({ useLiveRegion: () => ({}) }));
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

/** Presses the status row's round mark, the practice's microphone switch. */
const pressMark = async () =>
  act(async () => {
    fireEvent.click(screen.getByTestId("practice-status-mark"));
  });
const turn = async (direction: "previous" | "next") =>
  act(async () => {
    fireEvent.click(screen.getByText(direction));
  });
/** Delivers a final transcript to the `n`th listening session. */
const say = (n: number, words: string) =>
  act(() => native.listen.mock.calls[n][1].onTranscripts([words], true));

it("starts and stops from the status row's mark, as the game's voice panel does, with no text button", async () => {
  render(<VoicePractice />);
  expect(screen.queryByText("voiceInput.practiceStart")).toBeNull();
  expect(screen.getByText("moveInputDock.status.paused")).toBeTruthy();
  expect(screen.getByText("moveInputDock.status.pausedHint")).toBeTruthy();
  const mark = screen.getByTestId("practice-status-mark");
  expect(mark.getAttribute("aria-label")).toBe("moveInputDock.startListening");
  await pressMark();
  expect(native.listen).toHaveBeenCalledTimes(1);
  expect(screen.getByText("moveInputDock.status.starting")).toBeTruthy();
  act(() => native.listen.mock.calls[0][1].onStart());
  expect(screen.getByText("moveInputDock.status.listening")).toBeTruthy();
  expect(screen.getByText("voiceInput.practiceListeningHint")).toBeTruthy();
  expect(screen.getByTestId("listening-meter")).toBeTruthy();
  expect(mark.getAttribute("aria-label")).toBe("moveInputDock.stopListening");
  await pressMark();
  expect(native.abort).toHaveBeenCalledTimes(1);
  expect(screen.getByText("moveInputDock.status.paused")).toBeTruthy();
});

it("practices on demand, preserves the transcript, and discards late results on another card and on close", async () => {
  const close = vi.fn();
  const view = render(<VoicePracticeSheet visible onClose={close} />);
  expect(native.listen).not.toHaveBeenCalled();
  await pressMark();
  say(0, "Night F3");
  expect(screen.getByText("Night F3")).toBeTruthy();
  expect(screen.getByText("voiceInput.matched")).toBeTruthy();
  await pressMark();
  say(1, "D4");
  expect(screen.getByText("d4", { selector: "span" })).toBeTruthy();
  await pressMark();
  await turn("next");
  say(2, "Knight F3");
  expect(screen.queryByText("Knight F3")).toBeNull();
  expect(screen.getByText("e4")).toBeTruthy();
  await pressMark();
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
  await pressMark();
  say(0, "D4");
  expect(screen.getByTestId("solved").textContent).toBe("");
  await pressMark();
  say(1, "Knight F3");
  expect(screen.getByTestId("solved").textContent).toBe("0");
});

it("clears what was heard on another card, and keeps what was solved on coming back", async () => {
  render(<VoicePractice />);
  await pressMark();
  say(0, "Knight F3");
  expect(screen.getByText("voiceInput.matched")).toBeTruthy();
  await turn("next");
  expect(screen.queryByText("voiceInput.matched")).toBeNull();
  expect(screen.queryByText("Knight F3")).toBeNull();
  expect(screen.getByText("moveInputDock.status.paused")).toBeTruthy();
  await turn("previous");
  expect(screen.getByText("Nf3")).toBeTruthy();
  expect(screen.queryByText("voiceInput.matched")).toBeNull();
  expect(screen.getByTestId("solved").textContent).toBe("0");
});

it("stops the microphone when the card turns while it listens", async () => {
  render(<VoicePractice />);
  await pressMark();
  expect(native.listen).toHaveBeenCalledTimes(1);
  expect(native.abort).not.toHaveBeenCalled();
  await turn("next");
  expect(native.abort).toHaveBeenCalledTimes(1);
  expect(screen.getByText("moveInputDock.status.paused")).toBeTruthy();
});

it("offers the system settings under the status row once the microphone is refused", async () => {
  // Widened to the recognizer's type: the fake's own answer is inferred as
  // always granted, which would reject a refusal.
  vi.spyOn(
    native as SpeechRecognizer,
    "requestMicrophonePermission",
  ).mockResolvedValueOnce({
    granted: false,
    canAskAgain: false,
  });
  render(<VoicePractice />);
  expect(screen.queryByText("voiceInput.openSettings")).toBeNull();
  await pressMark();
  expect(native.listen).not.toHaveBeenCalled();
  expect(screen.getByText("moveInputDock.status.pausedHint")).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByText("voiceInput.openSettings"));
  });
  expect(Linking.openSettings).toHaveBeenCalledTimes(1);
});
