import type { RefObject } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import type { ButtonInputHandle } from "../ai-game/components/ButtonInput";
import type { VoiceAvailability } from "../voice-input/voice-availability";
import type { InputDockMode } from "./input-dock-mode";
import { useMoveInput, type MoveInputSource } from "./useMoveInput";

/** What the mocked stores and screen state answer with, set per test. */
const env = vi.hoisted(() => ({
  focused: true,
  mode: "voice" as InputDockMode,
  loaded: true,
  availability: { kind: "available" } as VoiceAvailability,
}));

const useVoicePanel = vi.hoisted(() =>
  vi.fn((_options: unknown) => ({
    available: true,
    listening: false,
    subscribeVolume: () => () => {},
    status: { kind: "paused" },
    toggleMicrophone: () => {},
  })),
);
vi.mock("../voice-input/useVoicePanel", () => ({ useVoicePanel }));
vi.mock("expo-router", () => ({ useIsFocused: () => env.focused }));
vi.mock("expo-linking", () => ({ openSettings: vi.fn() }));
vi.mock("../voice-input/settings", () => ({
  useVoiceInputSettings: () => ({
    settings: {
      autoSubmit: true,
      speakAiMoves: true,
      speakOwnMoves: false,
      spokenGuidance: false,
    },
    updateSettings: () => {},
  }),
}));
vi.mock("./input-dock-mode", () => ({
  useInputDockMode: () => ({
    settings: { mode: env.mode },
    updateSettings: () => {},
    isLoaded: env.loaded,
  }),
}));
vi.mock("../voice-input/voice-availability", () => ({
  useVoiceAvailability: () => env.availability,
  reportVoiceUnavailable: vi.fn(),
  retryVoice: vi.fn(),
}));

type PanelOptions = {
  open: boolean;
  suspended: boolean;
  ownMove: string | null;
  aiMoveSignal: number;
  aiMove: string | null;
  onMove: (san: AlgebraicNotation) => unknown;
  onHeardMove: (san: AlgebraicNotation) => void;
};

/** The options the hook last gave the voice panel. */
function panel(): PanelOptions {
  const calls = useVoicePanel.mock.calls;
  return calls[calls.length - 1][0] as PanelOptions;
}

function setup({
  accepts = true,
  suspended = false,
}: { accepts?: boolean; suspended?: boolean } = {}) {
  const onSubmit = vi.fn(
    (_move: AlgebraicNotation, _source: MoveInputSource) => accepts,
  );
  const onEdit = vi.fn();
  const hook = renderHook(
    ({ suspended }: { suspended: boolean }) =>
      useMoveInput({
        fen: "start",
        enabled: true,
        suspended,
        onSubmit,
        onEdit,
        ply: 2,
        ownMove: "e4",
        opponentMoveSignal: 1,
        opponentMove: "e5",
      }),
    { initialProps: { suspended } },
  );
  // Stands in for the dock the screen renders the ref onto.
  const field = { clear: vi.fn(), setInput: vi.fn() };
  (
    hook.result.current.dock.ref as RefObject<ButtonInputHandle | null>
  ).current = field;
  return { ...hook, onSubmit, onEdit, field };
}

beforeEach(() => {
  env.focused = true;
  env.mode = "voice";
  env.loaded = true;
  env.availability = { kind: "available" };
  useVoicePanel.mockClear();
});

describe("useMoveInput", () => {
  it("opens the voice panel while focused, on the remembered voice panel", () => {
    setup();
    expect(panel().open).toBe(true);
  });

  it("closes the voice panel when the screen loses focus, so a screen underneath never hears a move said to the one on top", () => {
    const { rerender } = setup();
    env.focused = false;
    rerender({ suspended: false });
    expect(panel().open).toBe(false);
  });

  it("does not listen when the remembered panel is not the voice panel", () => {
    env.mode = "keys";
    setup();
    expect(panel().open).toBe(false);
  });

  it("does not listen before the remembered panel has been read", () => {
    env.loaded = false;
    setup();
    expect(panel().open).toBe(false);
  });

  it("does not listen where voice is unavailable", () => {
    env.availability = {
      kind: "unavailable",
      reason: "no-microphone",
      retryable: false,
    };
    const { result } = setup();
    expect(panel().open).toBe(false);
    expect(result.current.dock.voice).toBeUndefined();
    expect(result.current.dock.voiceUnavailable?.reason).toBe("no-microphone");
  });

  it("stops the microphone while the voice help is open", () => {
    const { result } = setup();
    expect(panel().suspended).toBe(false);
    act(() => result.current.dock.voice?.onHelpOpenChange(true));
    expect(panel().suspended).toBe(true);
    act(() => result.current.dock.voice?.onHelpOpenChange(false));
    expect(panel().suspended).toBe(false);
  });

  it("stops the microphone while the screen's own dialog is up", () => {
    setup({ suspended: true });
    expect(panel().suspended).toBe(true);
  });

  it("sends a heard move as voice and a move from the field as typed", () => {
    const { result, onSubmit } = setup();
    panel().onMove("Nf3" as AlgebraicNotation);
    expect(onSubmit).toHaveBeenLastCalledWith("Nf3", "voice");
    result.current.dock.onSubmit("d4" as AlgebraicNotation);
    expect(onSubmit).toHaveBeenLastCalledWith("d4", "typed");
  });

  it("tells the voice panel that the screen refused a spoken move", () => {
    setup({ accepts: false });
    expect(panel().onMove("a3" as AlgebraicNotation)).toBe(false);
  });

  it("tells the voice panel that the screen took a spoken move", () => {
    setup({ accepts: true });
    expect(panel().onMove("a3" as AlgebraicNotation)).toBe(true);
  });

  it("puts a heard move in the field after telling the screen of the edit", () => {
    const { onEdit, field } = setup();
    panel().onHeardMove("Nc3" as AlgebraicNotation);
    expect(field.setInput).toHaveBeenCalledWith("Nc3");
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit.mock.invocationCallOrder[0]).toBeLessThan(
      field.setInput.mock.invocationCallOrder[0],
    );
  });

  it("reads the opponent's move and the player's own as the screen gives them", () => {
    setup();
    expect(panel()).toMatchObject({
      ownMove: "e4",
      aiMoveSignal: 1,
      aiMove: "e5",
    });
  });

  it("keeps the callbacks it hands on when the screen passes new ones each render, and calls the latest", () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => false);
    const secondEdit = vi.fn();
    const { result, rerender } = renderHook(
      ({ onSubmit, onEdit }: { onSubmit: () => boolean; onEdit: () => void }) =>
        useMoveInput({
          fen: "start",
          enabled: true,
          onSubmit,
          onEdit,
          ply: 0,
          ownMove: null,
          opponentMoveSignal: 0,
          opponentMove: null,
        }),
      { initialProps: { onSubmit: first, onEdit: vi.fn() } },
    );
    const before = {
      onMove: panel().onMove,
      onHeardMove: panel().onHeardMove,
      onSubmit: result.current.dock.onSubmit,
      onEdit: result.current.dock.onEdit,
    };
    rerender({ onSubmit: second, onEdit: secondEdit });
    expect(panel().onMove).toBe(before.onMove);
    expect(panel().onHeardMove).toBe(before.onHeardMove);
    expect(result.current.dock.onSubmit).toBe(before.onSubmit);
    expect(result.current.dock.onEdit).toBe(before.onEdit);

    expect(panel().onMove("a3" as AlgebraicNotation)).toBe(false);
    expect(second).toHaveBeenCalledWith("a3", "voice");
    expect(first).not.toHaveBeenCalled();
    result.current.dock.onEdit?.();
    expect(secondEdit).toHaveBeenCalledTimes(1);
  });

  it("empties the field on clear", () => {
    const { result, field } = setup();
    result.current.clear();
    expect(field.clear).toHaveBeenCalled();
  });

  it("reports whether a sheet the dock opened is up", () => {
    const { result } = setup();
    expect(result.current.sheetOpen).toBe(false);
    act(() => result.current.dock.onSheetOpenChange?.(true));
    expect(result.current.sheetOpen).toBe(true);
  });
});
