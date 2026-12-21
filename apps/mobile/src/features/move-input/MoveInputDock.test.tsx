import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MoveInputDock, type MoveInputDockVoice } from "./MoveInputDock";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native", () => {
  const Box = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return {
    StyleSheet: { create: (s: unknown) => s },
    View: Box,
    TextInput: () => null,
    AccessibilityInfo: { isReduceMotionEnabled: async () => false },
    Text: Box,
    ScrollView: Box,
    Keyboard: { dismiss: vi.fn() },
    Platform: { OS: "ios" },
    Pressable: ({
      onPress,
      children,
      disabled,
      testID,
    }: {
      onPress: () => void;
      children: ReactNode;
      disabled: boolean;
      testID?: string;
    }) => (
      <button disabled={disabled} onClick={onPress} data-testid={testID}>
        {children}
      </button>
    ),
  };
});
vi.mock("lucide-react-native", () => ({
  Keyboard: () => null,
  Mic: () => null,
  MicOff: () => null,
  Volume2: () => null,
  Settings: () => null,
  Delete: () => null,
  Check: () => null,
  ChevronDown: () => null,
  ArrowLeftRight: () => null,
}));
vi.mock("../../theme", () => ({
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: { minSize: 44 },
  borderRadius: {},
  monoFont: "mono",
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../components", () => ({
  InfoButton: () => null,
  ListSection: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SwitchRow: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: boolean;
    onChange: (v: boolean) => void;
  }) => (
    <button aria-pressed={value} onClick={() => onChange(!value)}>
      {label}
    </button>
  ),
  ListRow: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button onClick={onPress}>{title}</button>
  ),
}));
vi.mock("../../components/Button", () => ({
  Button: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button disabled={disabled} onClick={onPress}>
      {title}
    </button>
  ),
}));
vi.mock("../../components/BottomSheet", () => ({
  useSheetWidth: () => 390,
  BottomSheet: ({
    visible,
    onClose,
    children,
  }: {
    visible: boolean;
    onClose: () => void;
    children: ReactNode;
  }) =>
    visible ? (
      <>
        {children}
        <button onClick={onClose}>dismiss</button>
      </>
    ) : null,
}));
vi.mock("../help/PagedSheet", () => ({
  PagedSheet: ({
    visible,
    detail,
    pages,
    onClose,
  }: {
    visible: boolean;
    detail?: { content: ReactNode; onBack?: () => void };
    pages: { visual: ReactNode }[];
    onClose: () => void;
  }) =>
    visible ? (
      <>
        {detail?.content ?? pages[0].visual}
        {detail?.onBack && <button onClick={detail.onBack}>back</button>}
        <button onClick={onClose}>close</button>
      </>
    ) : null,
}));
vi.mock("../voice-input/VoicePracticeSheet", () => ({
  VoicePractice: ({ initialIndex }: { initialIndex: number }) => (
    <div>practice session from {initialIndex}</div>
  ),
}));
vi.mock("../voice-input/ListeningMeter", () => ({}));
vi.mock("../ai-game/keyboard-help/KeyboardPractice", () => ({
  KeyboardPractice: ({ initialIndex }: { initialIndex: number }) => (
    <div>keyboard practice session from {initialIndex}</div>
  ),
}));
vi.mock("../ai-game/keyboard-help/KeyCaps", () => ({ KeyCaps: () => null }));
vi.mock("../../layout/use-font-scale", () => ({ useFontScale: () => 1 }));
vi.mock("../ai-game/components/ButtonInput", () => ({
  ACTION_ICON_SIZE: 20,
  Key: () => null,
}));
vi.mock("@blindfold-chess/features/ai-game/notation-input/client", () => ({
  useNotationInput: () => ({ state: { input: "" } }),
}));
const props = {
  fen: "",
  mode: "closed",
  disabled: false,
  onSubmit: vi.fn(),
  onModeChange: vi.fn(),
} as const;
const voice: MoveInputDockVoice = {
  status: { kind: "paused" },
  listening: false,
  subscribeVolume: vi.fn(),
  onToggleMicrophone: vi.fn(),
  onHelpOpenChange: vi.fn(),
  onSettingsChange: vi.fn(),
  onOpenSystemSettings: vi.fn(),
  settings: {
    autoSubmit: true,
    speakAiMoves: true,
    speakOwnMoves: false,
    spokenGuidance: false,
  },
};

it("offers only keyboard help without recognition", () => {
  render(<MoveInputDock {...props} />);
  expect(screen.queryByText(/voiceHelp.open/)).toBeNull();
  fireEvent.click(screen.getByText(/moveInputDock.keyHelp/));
  expect(screen.getByText("keyboardHelp.examples.piece")).toBeTruthy();
  expect(screen.getByText("keyboardHelp.examples.pawn")).toBeTruthy();
});

it("links each row of the guide to its help only, with no way straight into a practice", () => {
  render(<MoveInputDock {...props} voice={voice} />);
  const links = [...document.querySelectorAll("[data-testid^=dock-guide-]")];
  expect(links.map((link) => link.getAttribute("data-testid"))).toEqual([
    "dock-guide-keys",
    "dock-guide-voice",
  ]);
});

it("opens keyboard practice from a page of the keyboard help, and goes back to the help", () => {
  const suspend = vi.fn();
  render(
    <MoveInputDock
      {...props}
      voice={{ ...voice, onHelpOpenChange: suspend }}
    />,
  );
  fireEvent.click(screen.getByText(/moveInputDock.keyHelp/));
  expect(screen.queryByText(/keyboard practice session/)).toBeNull();
  fireEvent.click(screen.getByText("keyboardHelp.practice.title"));
  // The first page's move is the first task.
  expect(screen.getByText("keyboard practice session from 0")).toBeTruthy();
  fireEvent.click(screen.getByText("back"));
  expect(screen.queryByText(/keyboard practice session/)).toBeNull();
  expect(screen.getByText("keyboardHelp.examples.piece")).toBeTruthy();
  fireEvent.click(screen.getByText("keyboardHelp.practice.title"));
  fireEvent.click(screen.getByText("close"));
  expect(screen.queryByText(/keyboard practice session/)).toBeNull();
  expect(screen.queryByText("keyboardHelp.examples.piece")).toBeNull();
  expect(suspend).not.toHaveBeenCalled();
});

it("opens the keyboard help on its pages again after it was closed in the practice", () => {
  render(<MoveInputDock {...props} />);
  fireEvent.click(screen.getByText(/moveInputDock.keyHelp/));
  fireEvent.click(screen.getByText("keyboardHelp.practice.title"));
  fireEvent.click(screen.getByText("close"));
  fireEvent.click(screen.getByText(/moveInputDock.keyHelp/));
  expect(screen.queryByText(/keyboard practice session/)).toBeNull();
  expect(screen.getByText("keyboardHelp.examples.piece")).toBeTruthy();
});

it("tells the screen while the keyboard help is open, which the voice suspension does not cover", () => {
  const sheetOpenChange = vi.fn();
  const suspend = vi.fn();
  render(
    <MoveInputDock
      {...props}
      voice={{ ...voice, onHelpOpenChange: suspend }}
      onSheetOpenChange={sheetOpenChange}
    />,
  );
  fireEvent.click(screen.getByText(/moveInputDock.keyHelp/));
  expect(sheetOpenChange.mock.calls).toEqual([[true]]);
  fireEvent.click(screen.getByText("keyboardHelp.practice.title"));
  fireEvent.click(screen.getByText("close"));
  expect(sheetOpenChange.mock.calls).toEqual([[true], [false]]);
  expect(suspend).not.toHaveBeenCalled();
});

it("keeps game recognition suspended from voice help through practice", () => {
  const suspend = vi.fn();
  render(
    <MoveInputDock
      {...props}
      voice={{ ...voice, onHelpOpenChange: suspend }}
    />,
  );
  fireEvent.click(screen.getByText(/voiceHelp.open/));
  fireEvent.click(screen.getByText("voiceInput.practice"));
  expect(screen.getByText("practice session from 0")).toBeTruthy();
  expect(suspend.mock.calls).toEqual([[true]]);
  fireEvent.click(screen.getByText("back"));
  expect(screen.queryByText(/practice session/)).toBeNull();
  fireEvent.click(screen.getByText("voiceInput.practice"));
  expect(suspend.mock.calls).toEqual([[true]]);
  fireEvent.click(screen.getByText("close"));
  expect(suspend.mock.calls).toEqual([[true], [false]]);
  expect(props.onSubmit).not.toHaveBeenCalled();
});

it.each(["waiting", "speaking"] as const)(
  "lets the voice help's practice open only once the player can speak (%s)",
  (kind) => {
    const busy: MoveInputDockVoice = {
      ...voice,
      status: kind === "speaking" ? { kind, text: "Nf6" } : { kind: "waiting" },
    };
    const view = render(<MoveInputDock {...props} voice={busy} />);
    fireEvent.click(screen.getByText(/voiceHelp.open/));
    const practice = () => screen.getByText("voiceInput.practice");
    expect((practice() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(practice());
    expect(screen.queryByText(/practice session/)).toBeNull();
    view.rerender(<MoveInputDock {...props} voice={voice} />);
    expect((practice() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(practice());
    expect(screen.getByText("practice session from 0")).toBeTruthy();
  },
);

it("lets the microphone cut a spoken guide short, but not the reading of a move", () => {
  const toggle = vi.fn();
  const speaking = (source?: "guide") => (
    <MoveInputDock
      {...props}
      mode="voice"
      voice={{
        ...voice,
        status: { kind: "speaking", text: "retry", source },
        onToggleMicrophone: toggle,
      }}
    />
  );
  const view = render(speaking("guide"));
  const mark = () =>
    screen.getByTestId("dock-status-mark") as HTMLButtonElement;
  expect(mark().disabled).toBe(false);
  fireEvent.click(mark());
  expect(toggle).toHaveBeenCalledOnce();

  view.rerender(speaking());
  expect(mark().disabled).toBe(true);
});

it("keeps auto-submit in the dock and shares all four settings while the microphone is suspended", () => {
  const suspend = vi.fn();
  const change = vi.fn();
  const panel = (autoSubmit: boolean) => (
    <MoveInputDock
      {...props}
      mode="voice"
      voice={{
        ...voice,
        settings: { ...voice.settings, autoSubmit },
        onHelpOpenChange: suspend,
        onSettingsChange: change,
      }}
    />
  );
  const view = render(panel(true));
  const auto = "voiceInput.autoSubmit";
  expect(screen.queryByText("voiceInput.spokenGuidance")).toBeNull();
  fireEvent.click(screen.getByText(auto));
  expect(change).toHaveBeenCalledWith({ autoSubmit: false });
  view.rerender(panel(false));
  fireEvent.click(screen.getByText("voiceInput.moreSettings"));
  expect(suspend.mock.calls).toEqual([[true]]);
  expect(screen.getAllByText(auto)[1].getAttribute("aria-pressed")).toBe(
    "false",
  );
  expect(screen.getByText("voiceInput.speakOwnMoves")).toBeTruthy();
  expect(screen.getByText("voiceInput.speakAiMoves")).toBeTruthy();
  fireEvent.click(screen.getByText("voiceInput.spokenGuidance"));
  expect(change).toHaveBeenLastCalledWith({ spokenGuidance: true });
  fireEvent.click(screen.getAllByText(auto)[1]);
  expect(change).toHaveBeenLastCalledWith({ autoSubmit: true });
  view.rerender(panel(true));
  fireEvent.click(screen.getByText("dismiss"));
  expect(suspend.mock.calls).toEqual([[true], [false]]);
  expect(screen.getByText(auto).getAttribute("aria-pressed")).toBe("true");
});
