import { type ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { SpeechEvents, SpeechRecognizer } from "./speech-recognizer";
import { VoicePracticeSheet } from "./VoicePracticeSheet";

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
vi.mock("../../components/Button", () => ({
  Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button onClick={onPress}>{title}</button>
  ),
}));

it("practices on demand, preserves the transcript, and discards late results on next and close", async () => {
  const close = vi.fn();
  const view = render(<VoicePracticeSheet visible onClose={close} />);
  expect(native.listen).not.toHaveBeenCalled();
  const press = async (key: string) =>
    act(async () => {
      fireEvent.click(screen.getByText("voiceInput." + key));
    });
  await press("practiceStart");
  act(() => native.listen.mock.calls[0][1].onTranscripts(["Night F3"], true));
  expect(screen.getByText("Night F3")).toBeTruthy();
  expect(screen.getByText("voiceInput.matched")).toBeTruthy();
  await press("again");
  act(() => native.listen.mock.calls[1][1].onTranscripts(["D4"], true));
  expect(screen.getByText("d4", { selector: "span" })).toBeTruthy();
  await press("again");
  await press("nextExample");
  act(() => native.listen.mock.calls[2][1].onTranscripts(["Knight F3"], true));
  expect(screen.queryByText("Knight F3")).toBeNull();
  expect(screen.getByText("e4")).toBeTruthy();
  await press("practiceStart");
  view.rerender(<VoicePracticeSheet visible={false} onClose={close} />);
  expect(native.abort).toHaveBeenCalledTimes(4);
});
