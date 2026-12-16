import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { MoveSpeaker } from "./move-speaker";
import type { SpeechEvents, SpeechRecognizer } from "./speech-recognizer";
import { useVoicePanel } from "./useVoicePanel";

const ready = vi.hoisted(() => vi.fn());
vi.mock("../../lib/haptics", () => ({ microphoneReadyHaptics: ready }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" } }),
}));
vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageTag: "en-US" }],
}));
vi.mock("expo-speech", () => ({ speak: vi.fn(), stop: vi.fn() }));
vi.mock("./speech-recognizer", () => ({ getSpeechRecognizer: () => null }));

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4_E5 =
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

function fakes() {
  let events: SpeechEvents | null = null;
  const recognizer = {
    requestMicrophonePermission: vi.fn(async () => ({
      granted: true,
      canAskAgain: false,
    })),
    hasOnDeviceModel: vi.fn(async () => true),
    downloadOnDeviceModel: vi.fn(),
    listen: vi.fn((_options, given: SpeechEvents) => {
      events = given;
      return () => {
        events = null;
      };
    }),
    abort: vi.fn(),
  } satisfies SpeechRecognizer;
  let spoken: (() => void) | null = null;
  const speaker = {
    speak: vi.fn((_text: string, _lang: string, onEnd: () => void) => {
      spoken = onEnd;
    }),
    stop: vi.fn(),
  } satisfies MoveSpeaker;
  return {
    recognizer,
    speaker,
    say: (...transcripts: string[]) =>
      act(async () => {
        const current = events;
        current?.onTranscripts(transcripts);
        current?.onEnd();
      }),
    silence: () =>
      act(async () => {
        events?.onEnd();
      }),
    finishSpeaking: () =>
      act(async () => {
        spoken?.();
      }),
  };
}

type Props = {
  open: boolean;
  fen: string;
  enabled: boolean;
  autoSubmit: boolean;
  aiMoveSignal: number;
  aiMove: string | null;
};

async function setup(props: Partial<Props> = {}) {
  const f = fakes();
  const onMove = vi.fn();
  const onHeardMove = vi.fn();
  const hook = renderHook(
    (p: Props) =>
      useVoicePanel({
        ...p,
        speakAiMoves: true,
        onMove,
        onHeardMove,
        recognizer: f.recognizer,
        speaker: f.speaker,
      }),
    {
      initialProps: {
        open: true,
        fen: START,
        enabled: true,
        autoSubmit: true,
        aiMoveSignal: 0,
        aiMove: null,
        ...props,
      },
    },
  );
  // Lets the permission check before listening settle.
  await act(async () => {});
  return { ...hook, ...f, onMove, onHeardMove };
}

describe("useVoicePanel", () => {
  it("listens by itself on the player's turn while open", async () => {
    const { recognizer, result } = await setup();
    expect(recognizer.listen).toHaveBeenCalledTimes(1);
    expect(result.current.status.kind).toBe("starting");
    act(() => recognizer.listen.mock.calls[0][1].onStart());
    expect(result.current.status).toEqual({ kind: "listening" });
  });

  it("listens to nothing while the panel is closed", async () => {
    const { recognizer } = await setup({ open: false });
    expect(recognizer.listen).not.toHaveBeenCalled();
  });

  it("plays a recognized move at once", async () => {
    const { say, onMove, onHeardMove } = await setup();
    await say("knight f3");
    expect(onMove).toHaveBeenCalledWith("Nf3");
    expect(onHeardMove).not.toHaveBeenCalled();
  });

  it("with autoSubmit off, leaves the move for the submit key and stops listening", async () => {
    const { say, onMove, onHeardMove, recognizer, result } = await setup({
      autoSubmit: false,
    });
    await say("knight f3");
    expect(onMove).not.toHaveBeenCalled();
    expect(onHeardMove).toHaveBeenCalledWith("Nf3");
    expect(result.current.status).toEqual({ kind: "confirm", move: "Nf3" });
    expect(recognizer.listen).toHaveBeenCalledTimes(1);
  });

  it("listens again after something that is no move, saying what was heard", async () => {
    const { say, recognizer, result } = await setup();
    await say("hello there");
    await act(async () => {});
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
    act(() => recognizer.listen.mock.calls[1][1].onStart());
    expect(result.current.status).toEqual({
      kind: "listening",
      retry: { kind: "not-recognized", heard: "hello there" },
    });
  });

  it("stops after hearing nothing, until the microphone is pressed", async () => {
    const { silence, recognizer, result } = await setup();
    await silence();
    expect(result.current.status).toEqual({
      kind: "paused",
      notice: { kind: "not-heard" },
    });
    expect(recognizer.listen).toHaveBeenCalledTimes(1);

    await act(async () => result.current.toggleMicrophone());
    await act(async () => {});
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("stops listening when the microphone is pressed", async () => {
    const { recognizer, result } = await setup();
    await act(async () => result.current.toggleMicrophone());
    expect(recognizer.abort).toHaveBeenCalled();
    expect(result.current.status).toEqual({ kind: "paused" });
  });

  it("reads the AI's reply aloud and listens once it is read", async () => {
    const { recognizer, speaker, finishSpeaking, rerender, result } =
      await setup({ enabled: false });
    rerender({
      open: true,
      fen: AFTER_E4_E5,
      enabled: true,
      autoSubmit: true,
      aiMoveSignal: 1,
      aiMove: "e5",
    });
    await act(async () => {});
    expect(speaker.speak).toHaveBeenCalledWith(
      "e5",
      "en-US",
      expect.any(Function),
    );
    expect(result.current.status).toEqual({ kind: "speaking", text: "e5" });
    expect(recognizer.listen).not.toHaveBeenCalled();

    await finishSpeaking();
    await act(async () => {});
    expect(recognizer.listen).toHaveBeenCalledTimes(1);
  });

  it("does not read a move made while the panel was closed", async () => {
    const { speaker, rerender } = await setup({ open: false, enabled: false });
    rerender({
      open: false,
      fen: AFTER_E4_E5,
      enabled: true,
      autoSubmit: true,
      aiMoveSignal: 1,
      aiMove: "e5",
    });
    rerender({
      open: true,
      fen: AFTER_E4_E5,
      enabled: true,
      autoSubmit: true,
      aiMoveSignal: 1,
      aiMove: "e5",
    });
    await act(async () => {});
    expect(speaker.speak).not.toHaveBeenCalled();
  });
});
