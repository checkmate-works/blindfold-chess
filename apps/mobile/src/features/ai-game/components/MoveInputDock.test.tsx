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
  Settings: () => null,
  Delete: () => null,
  Check: () => null,
  ChevronDown: () => null,
  ArrowLeftRight: () => null,
}));
vi.mock("../../../theme", () => ({
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: { minSize: 44 },
  borderRadius: {},
  monoFont: "mono",
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../../components", () => ({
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
vi.mock("../../../components/Button", () => ({
  Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button onClick={onPress}>{title}</button>
  ),
}));
vi.mock("../../../components/BottomSheet", () => ({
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
vi.mock("../../help/PagedSheet", () => ({
  PagedSheet: ({
    visible,
    detail,
    pages,
    onClose,
  }: {
    visible: boolean;
    detail?: { content: ReactNode };
    pages: { visual: ReactNode }[];
    onClose: () => void;
  }) =>
    visible ? (
      <>
        {detail?.content ?? pages[0].visual}
        <button onClick={onClose}>close</button>
      </>
    ) : null,
}));
vi.mock("../../voice-input/VoicePracticeSheet", () => ({
  VoicePractice: () => <div>practice session</div>,
}));
vi.mock("../../voice-input/ListeningMeter", () => ({}));
vi.mock("../keyboard-help/KeyboardPractice", () => ({
  KeyboardPractice: () => <div>keyboard practice session</div>,
}));
vi.mock("../keyboard-help/KeyCaps", () => ({ KeyCaps: () => null }));
vi.mock("../../../layout/use-font-scale", () => ({ useFontScale: () => 1 }));
vi.mock("./ButtonInput", () => ({ ACTION_ICON_SIZE: 20, Key: () => null }));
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

it("opens keyboard practice from the guide's keyboard row", () => {
  render(<MoveInputDock {...props} voice={voice} />);
  fireEvent.click(screen.getByTestId("dock-guide-keysPractice"));
  expect(screen.getByText("keyboard practice session")).toBeTruthy();
  expect(screen.queryByText("practice session")).toBeNull();
});

it("opens keyboard practice from a page of the keyboard help, and closes it", () => {
  const suspend = vi.fn();
  render(
    <MoveInputDock
      {...props}
      voice={{ ...voice, onHelpOpenChange: suspend }}
    />,
  );
  fireEvent.click(screen.getByText(/moveInputDock.keyHelp/));
  expect(screen.queryByText("keyboard practice session")).toBeNull();
  fireEvent.click(screen.getByText("keyboardHelp.practice.title"));
  expect(screen.getByText("keyboard practice session")).toBeTruthy();
  fireEvent.click(screen.getByText("close"));
  expect(screen.queryByText("keyboard practice session")).toBeNull();
  expect(screen.queryByText("keyboardHelp.examples.piece")).toBeNull();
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
  expect(screen.getByText("practice session")).toBeTruthy();
  expect(suspend.mock.calls).toEqual([[true]]);
  fireEvent.click(screen.getByText("close"));
  expect(suspend.mock.calls).toEqual([[true], [false]]);
  expect(props.onSubmit).not.toHaveBeenCalled();
});

it("allows direct practice only once the player can speak", () => {
  const view = render(
    <MoveInputDock
      {...props}
      voice={{ ...voice, status: { kind: "waiting" } }}
    />,
  );
  const practice = () =>
    fireEvent.click(screen.getByTestId("dock-guide-practice"));
  practice();
  expect(screen.queryByText("practice session")).toBeNull();
  view.rerender(<MoveInputDock {...props} voice={voice} />);
  practice();
  expect(screen.getByText("practice session")).toBeTruthy();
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
