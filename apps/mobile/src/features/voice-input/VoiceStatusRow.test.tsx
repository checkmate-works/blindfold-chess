import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { VoiceStatusRow } from "./VoiceStatusRow";

const motion = vi.hoisted(() => ({ reduce: false }));

vi.mock("react-native", () => ({
  StyleSheet: { create: (s: unknown) => s },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Text: "span",
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => motion.reduce,
  },
  Pressable: ({
    onPress,
    children,
    disabled,
    accessibilityRole,
    accessibilityLabel,
    accessibilityElementsHidden,
    testID,
  }: {
    onPress?: () => void;
    children: ReactNode;
    disabled: boolean;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    accessibilityElementsHidden?: boolean;
    testID?: string;
  }) => (
    <div
      role={accessibilityRole}
      aria-label={accessibilityLabel}
      aria-hidden={accessibilityElementsHidden}
      aria-disabled={disabled}
      onClick={disabled ? undefined : onPress}
      data-testid={testID}
    >
      {children}
    </div>
  ),
}));
vi.mock("lucide-react-native", () => ({
  Mic: () => <i data-testid="glyph-mic" />,
  MicOff: () => <i data-testid="glyph-mic-off" />,
  Volume2: () => <i data-testid="glyph-volume" />,
}));
// The react-native mock has no Platform; the announcement is the hook's own
// test, so the row only needs the props it spreads.
vi.mock("../../lib/live-region", () => ({ useLiveRegion: () => ({}) }));
vi.mock("../../theme", () => ({
  spacing: {},
  fontSize: {},
  fontWeight: {},
  useTheme: () => ({ colors: {} }),
}));
// The meter's own motion is tested beside it; here only whether it is drawn.
vi.mock("./ListeningMeter", () => ({
  ListeningMeter: () => <div data-testid="listening-meter" />,
}));

beforeEach(() => {
  motion.reduce = false;
});

/** Renders and lets the Reduce Motion query settle. */
const renderRow = async (ui: ReactNode) => {
  await act(async () => {
    render(ui);
  });
};

it("makes the mark a labelled button that runs its action when pressed", async () => {
  const onPressMark = vi.fn();
  await renderRow(
    <VoiceStatusRow
      mark="off"
      title="Paused"
      body="Press the microphone"
      onPressMark={onPressMark}
      markLabel="Start listening"
      markTestID="mark"
    />,
  );
  const mark = screen.getByTestId("mark");
  expect(mark.getAttribute("role")).toBe("button");
  expect(mark.getAttribute("aria-label")).toBe("Start listening");
  expect(mark.getAttribute("aria-hidden")).toBe("false");
  fireEvent.click(mark);
  expect(onPressMark).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Paused")).toBeTruthy();
  expect(screen.getByText("Press the microphone")).toBeTruthy();
});

it("keeps the mark a picture hidden from screen readers when it has no action", async () => {
  await renderRow(
    <VoiceStatusRow
      mark="idle"
      title="Waiting"
      body="Your opponent is thinking"
      markLabel="Unused"
      markTestID="mark"
    />,
  );
  const mark = screen.getByTestId("mark");
  expect(mark.getAttribute("role")).toBeNull();
  expect(mark.getAttribute("aria-label")).toBeNull();
  expect(mark.getAttribute("aria-hidden")).toBe("true");
  expect(mark.getAttribute("aria-disabled")).toBe("true");
});

it("shows the input level in the mark while recording", async () => {
  await renderRow(
    <VoiceStatusRow
      mark="recording"
      title="Listening"
      body="Say a move"
      subscribeVolume={() => () => {}}
    />,
  );
  expect(screen.getByTestId("listening-meter")).toBeTruthy();
  expect(screen.queryByTestId("glyph-mic")).toBeNull();
});

it("keeps the still microphone glyph while recording under Reduce Motion", async () => {
  motion.reduce = true;
  await renderRow(
    <VoiceStatusRow
      mark="recording"
      title="Listening"
      body="Say a move"
      subscribeVolume={() => () => {}}
    />,
  );
  expect(screen.queryByTestId("listening-meter")).toBeNull();
  expect(screen.getByTestId("glyph-mic")).toBeTruthy();
});

it("keeps the microphone glyph while recording when no input level is given", async () => {
  await renderRow(
    <VoiceStatusRow mark="recording" title="Listening" body="Say a move" />,
  );
  expect(screen.queryByTestId("listening-meter")).toBeNull();
  expect(screen.getByTestId("glyph-mic")).toBeTruthy();
});

it("draws a speaker while speaking and a crossed-out microphone while off", async () => {
  await renderRow(
    <>
      <VoiceStatusRow mark="speaking" title="Nf3" body="Reading" />
      <VoiceStatusRow mark="off" title="Paused" body="Press" />
    </>,
  );
  expect(screen.getByTestId("glyph-volume")).toBeTruthy();
  expect(screen.getByTestId("glyph-mic-off")).toBeTruthy();
});

it("draws the action under the texts and the trailing part", async () => {
  await renderRow(
    <VoiceStatusRow
      mark="off"
      title="Microphone refused"
      body="Allow it in Settings"
      action={<button>Open Settings</button>}
      trailing={<button>?</button>}
    />,
  );
  expect(screen.getByText("Open Settings")).toBeTruthy();
  expect(screen.getByText("?")).toBeTruthy();
});
