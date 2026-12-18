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
    Text: Box,
    ScrollView: Box,
    Keyboard: { dismiss: vi.fn() },
    Platform: { OS: "ios" },
    Pressable: ({
      onPress,
      children,
      disabled,
    }: {
      onPress: () => void;
      children: ReactNode;
      disabled: boolean;
    }) => (
      <button disabled={disabled} onClick={onPress}>
        {children}
      </button>
    ),
  };
});
vi.mock("lucide-react-native", () => ({
  Keyboard: () => null,
  Mic: () => null,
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
vi.mock("../../../components", () => ({}));
vi.mock("../../../components/Button", () => ({
  Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button onClick={onPress}>{title}</button>
  ),
}));
vi.mock("../../../components/BottomSheet", () => ({
  BottomSheet: ({
    visible,
    children,
  }: {
    visible: boolean;
    children: ReactNode;
  }) => (visible ? children : null),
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
vi.mock("./ButtonInput", () => ({ ACTION_ICON_SIZE: 20 }));
vi.mock("@blindfold-chess/features/ai-game/notation-input/client", () => ({
  useNotationInput: () => ({}),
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
  expect(screen.getByText("Nbd2")).toBeTruthy();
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
    fireEvent.click(screen.getByText(/moveInputDock.practiceLink/));
  practice();
  expect(screen.queryByText("practice session")).toBeNull();
  view.rerender(<MoveInputDock {...props} voice={voice} />);
  practice();
  expect(screen.getByText("practice session")).toBeTruthy();
});
