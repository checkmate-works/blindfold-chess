import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MoveSpeaker } from "./move-speaker";
import type { SpeechEvents, SpeechRecognizer } from "./speech-recognizer";
import { useVoicePanel } from "./useVoicePanel";

const ready = vi.hoisted(() => vi.fn());
vi.mock("../../lib/haptics", () => ({ microphoneReadyHaptics: ready }));
const languages = vi.hoisted(() => ({ app: "en", device: ["en-US"] }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: languages.app },
  }),
}));
vi.mock("expo-localization", () => ({
  getLocales: () => languages.device.map((languageTag) => ({ languageTag })),
}));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-speech", () => ({ speak: vi.fn(), stop: vi.fn() }));
vi.mock("./speech-recognizer", () => ({
  getSpeechRecognizer: () => null,
  prepareAudioSessionForSpeech: () => false,
}));

afterEach(() => {
  vi.useRealTimers();
  languages.app = "en";
  languages.device = ["en-US"];
});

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
    supportsOnDeviceRecognition: () => true,
    listen: vi.fn((_options, given: SpeechEvents) => {
      events = given;
      return () => {
        events = null;
      };
    }),
    pendingRelease: vi.fn<SpeechRecognizer["pendingRelease"]>(),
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
        current?.onTranscripts(transcripts, true);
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
  suspended?: boolean;
  autoSubmit: boolean;
  spokenGuidance?: boolean;
  speakOwnMoves?: boolean;
  ownMove?: string | null;
  ply?: number;
  aiMoveSignal: number;
  aiMove: string | null;
  onUnavailable?: () => void;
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
  it("asks for an origin in the app language and accepts only a matching square", async () => {
    languages.app = "ja";
    const { speaker, recognizer, finishSpeaking, say, onMove } = await setup({
      spokenGuidance: true,
      fen: "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1",
    });
    await say("ナイト d2");
    expect(speaker.speak).toHaveBeenCalledWith(
      "voiceInput.chooseOrigin",
      "ja-JP",
      expect.any(Function),
    );
    expect(recognizer.listen).toHaveBeenCalledOnce();
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
    await say("ビー ワン");
    expect(onMove).toHaveBeenCalledExactlyOnceWith("Nbd2");
  });

  it("does not submit a partial origin when the recognizer ends early", async () => {
    const { recognizer, finishSpeaking, say, onMove, onHeardMove } =
      await setup({
        spokenGuidance: true,
        fen: "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1",
      });
    await say("knight d2");
    await finishSpeaking();
    const events = recognizer.listen.mock.calls[1][1];
    act(() => {
      events.onTranscripts(["b1"], false);
      events.onEnd();
    });
    expect(onMove).not.toHaveBeenCalled();
    expect(onHeardMove).toHaveBeenCalledExactlyOnceWith("Nbd2");
  });

  it("explains an illegal move aloud before listening again", async () => {
    const { speaker, recognizer, finishSpeaking, say, onMove } = await setup({
      spokenGuidance: true,
    });
    await say("knight f6");
    expect(speaker.speak.mock.calls[0][0]).toBe(
      "I heard knight f6. voiceInput.illegalPrompt",
    );
    expect(onMove).not.toHaveBeenCalled();
    expect(recognizer.listen).toHaveBeenCalledOnce();
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a1", "a1"],
    ["ナイト エフ シックス", "knight f6"],
  ])(
    "echoes %s in English before the Japanese retry",
    async (heard, english) => {
      languages.app = "ja";
      languages.device = ["ja-JP", "en-GB"];
      const { speaker, recognizer, finishSpeaking, say, onMove } = await setup({
        spokenGuidance: true,
      });
      await say(heard);
      expect(speaker.speak).toHaveBeenCalledExactlyOnceWith(
        `I heard ${english}.`,
        "en-GB",
        expect.any(Function),
      );
      await finishSpeaking();
      expect(speaker.speak).toHaveBeenLastCalledWith(
        "voiceInput.illegalPrompt",
        "ja-JP",
        expect.any(Function),
      );
      expect(recognizer.listen).toHaveBeenCalledOnce();
      await finishSpeaking();
      expect(recognizer.listen).toHaveBeenCalledTimes(2);
      expect(onMove).not.toHaveBeenCalled();
    },
  );

  it("drops the localized prompt when closed mid-echo", async () => {
    languages.app = "ja";
    const { speaker, finishSpeaking, say, rerender } = await setup({
      spokenGuidance: true,
    });
    await say("a1");
    rerender({
      open: false,
      fen: START,
      enabled: true,
      autoSubmit: true,
      aiMoveSignal: 0,
      aiMove: null,
    });
    await finishSpeaking();
    expect(speaker.speak).toHaveBeenCalledOnce();
  });

  it("reopens only after the retry prompt, and pauses on silence", async () => {
    const { speaker, recognizer, finishSpeaking, say, silence } = await setup({
      spokenGuidance: true,
    });
    await say("unreadable");
    expect(speaker.speak.mock.calls[0][0]).toBe("voiceInput.retryMove");
    await finishSpeaking();
    await silence();
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("cuts the retry guide short when the microphone is pressed, listening once the voice stops", async () => {
    const { speaker, recognizer, finishSpeaking, say, result } = await setup({
      spokenGuidance: true,
    });
    await say("unreadable");
    expect(result.current.status.kind).toBe("speaking");
    await act(async () => result.current.toggleMicrophone());
    expect(speaker.stop).toHaveBeenCalled();
    // Not over the voice: the microphone waits for it to report the stop.
    expect(recognizer.listen).toHaveBeenCalledOnce();
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("keeps the origin asked for when its guide is cut short", async () => {
    const { finishSpeaking, say, result, onMove } = await setup({
      spokenGuidance: true,
      fen: "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1",
    });
    await say("knight d2");
    await act(async () => result.current.toggleMicrophone());
    await finishSpeaking();
    await say("b1");
    expect(onMove).toHaveBeenCalledExactlyOnceWith("Nbd2");
  });

  it("drops the localized prompt when the English echo is cut short", async () => {
    languages.app = "ja";
    const { speaker, recognizer, finishSpeaking, say, result } = await setup({
      spokenGuidance: true,
    });
    await say("a1");
    await act(async () => result.current.toggleMicrophone());
    await finishSpeaking();
    expect(speaker.speak).toHaveBeenCalledOnce();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("listens again when the silence guide is cut short", async () => {
    const { recognizer, finishSpeaking, silence, result } = await setup({
      spokenGuidance: true,
    });
    await silence();
    expect(result.current.status).toMatchObject({
      kind: "speaking",
      text: "voiceInput.silencePrompt",
    });
    await act(async () => result.current.toggleMicrophone());
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("cuts a guide still waiting for the recognizer before it is said", async () => {
    const { speaker, recognizer, say, result } = await setup({
      spokenGuidance: true,
    });
    let release!: () => void;
    recognizer.pendingRelease.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    await say("unreadable");
    await act(async () => result.current.toggleMicrophone());
    await act(async () => release());
    expect(speaker.speak).not.toHaveBeenCalled();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("reads a played move once before a fast AI reply", async () => {
    const props = {
      open: true,
      enabled: false,
      fen: START,
      autoSubmit: true,
      speakOwnMoves: true,
      ply: 1,
      ownMove: "Nf3",
      aiMoveSignal: 0,
      aiMove: null,
    };
    const { rerender, speaker, finishSpeaking, recognizer } = await setup({
      ...props,
      ply: 0,
    });
    expect(speaker.speak).not.toHaveBeenCalled();
    rerender(props);
    expect(speaker.speak.mock.calls[0][0]).toBe("You played knight f3");
    rerender({
      ...props,
      enabled: true,
      ply: 2,
      ownMove: null,
      aiMoveSignal: 1,
      aiMove: "e5",
    });
    expect(speaker.speak).toHaveBeenCalledOnce();
    await finishSpeaking();
    expect(speaker.speak.mock.calls[1][0]).toBe("Your opponent played e5");
    expect(recognizer.listen).not.toHaveBeenCalled();
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledOnce();
  });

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

  it("says what is being heard while it listens", async () => {
    const { recognizer, result } = await setup();
    await act(async () => {
      recognizer.listen.mock.calls[0][1].onStart();
    });
    await act(async () => {
      recognizer.listen.mock.calls[0][1].onTranscripts(["kni"], false);
    });
    expect(result.current.status).toEqual({
      kind: "listening",
      retry: undefined,
      heard: "kni",
    });
  });

  it("closes the microphone while suspended and opens it again after", async () => {
    const { recognizer, result, rerender } = await setup();
    const props = {
      open: true,
      fen: START,
      enabled: true,
      autoSubmit: true,
      aiMoveSignal: 0,
      aiMove: null,
    };
    expect(recognizer.listen).toHaveBeenCalledTimes(1);
    await act(async () => rerender({ ...props, suspended: true }));
    expect(recognizer.abort).toHaveBeenCalledOnce();
    expect(result.current.status).toEqual({ kind: "paused" });
    expect(recognizer.listen).toHaveBeenCalledTimes(1);
    await act(async () => rerender({ ...props, suspended: false }));
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("leaves an unsure move for the submit key even with autoSubmit on", async () => {
    const { say, onMove, onHeardMove, result } = await setup();
    await say("nine f3");
    expect(onMove).not.toHaveBeenCalled();
    expect(onHeardMove).toHaveBeenCalledWith("f3");
    expect(result.current.status).toEqual({ kind: "confirm", move: "f3" });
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

  it("listens again in the same position when the screen refuses a move", async () => {
    const { say, onMove, recognizer, result } = await setup();
    onMove.mockReturnValue(false);
    vi.useFakeTimers();
    await say("knight f3");
    expect(onMove).toHaveBeenCalledExactlyOnceWith("Nf3");
    expect(result.current.status.kind).toBe("starting");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("shows a refused move as incorrect-move in retry, each time it is refused", async () => {
    const { say, onMove, recognizer, result } = await setup();
    onMove.mockReturnValue(false);
    vi.useFakeTimers();
    for (const call of [1, 2]) {
      await say("knight f3");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      expect(recognizer.listen).toHaveBeenCalledTimes(call + 1);
      act(() => recognizer.listen.mock.calls[call][1].onStart());
      expect(result.current.status).toEqual({
        kind: "listening",
        retry: { kind: "incorrect-move", move: "Nf3" },
      });
    }
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  it("reads a refused move aloud before listening again when spokenGuidance is on", async () => {
    const { speaker, recognizer, finishSpeaking, say, onMove } = await setup({
      spokenGuidance: true,
    });
    onMove.mockReturnValue(false);
    await say("knight f3");
    expect(speaker.speak).toHaveBeenCalledExactlyOnceWith(
      "I heard knight f3. voiceInput.incorrectPrompt",
      "en-US",
      expect.any(Function),
    );
    expect(recognizer.listen).toHaveBeenCalledOnce();
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("reads the English echo of a refused move apart from the prompt in another app language", async () => {
    languages.app = "ja";
    languages.device = ["ja-JP", "en-GB"];
    const { speaker, recognizer, finishSpeaking, say, onMove } = await setup({
      spokenGuidance: true,
    });
    onMove.mockReturnValue(false);
    await say("ナイト エフ スリー");
    expect(speaker.speak).toHaveBeenCalledExactlyOnceWith(
      "I heard knight f3.",
      "en-GB",
      expect.any(Function),
    );
    await finishSpeaking();
    expect(speaker.speak).toHaveBeenLastCalledWith(
      "voiceInput.incorrectPrompt",
      "ja-JP",
      expect.any(Function),
    );
    expect(recognizer.listen).toHaveBeenCalledOnce();
    await finishSpeaking();
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
  });

  it("takes a move as played as before when onMove returns nothing", async () => {
    const { say, onMove, recognizer, result } = await setup();
    vi.useFakeTimers();
    await say("knight f3");
    expect(onMove).toHaveBeenCalledExactlyOnceWith("Nf3");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(recognizer.listen).toHaveBeenCalledOnce();
    expect(result.current.status).toEqual({ kind: "paused" });
  });

  it("listens again after something that is no move, saying what was heard", async () => {
    const { say, recognizer, result } = await setup();
    vi.useFakeTimers();
    await say("hello there");
    expect(result.current.status.kind).toBe("starting");
    expect(recognizer.listen).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(recognizer.listen).toHaveBeenCalledTimes(2);
    act(() => recognizer.listen.mock.calls[1][1].onStart());
    expect(result.current.status).toEqual({
      kind: "listening",
      retry: { kind: "not-recognized", heard: "hello there" },
    });
  });

  it("keeps the microphone open across final segments until a move", async () => {
    const { recognizer, result, onMove } = await setup();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onStart());
    act(() => events.onTranscripts(["Nights"], true));
    expect(result.current.status).toEqual({
      kind: "listening",
      retry: { kind: "not-recognized", heard: "Nights" },
    });
    act(() => events.onTranscripts(["knight c3"], true));
    expect(onMove).toHaveBeenCalledWith("Nc3");
    expect(recognizer.abort).toHaveBeenCalledOnce();
    expect(recognizer.listen).toHaveBeenCalledOnce();
  });

  it("waits for native teardown and ignores an older speech completion", async () => {
    const { recognizer, speaker, rerender, result } = await setup();
    const release = Promise.withResolvers<void>();
    recognizer.pendingRelease.mockReturnValueOnce(release.promise);
    const reply = {
      open: true,
      fen: AFTER_E4_E5,
      enabled: true,
      autoSubmit: true,
      aiMoveSignal: 1,
      aiMove: "e5",
    };
    rerender(reply);
    expect(recognizer.abort).toHaveBeenCalledOnce();
    expect(speaker.speak).not.toHaveBeenCalled();
    await act(async () => release.resolve());
    expect(speaker.speak).toHaveBeenCalledOnce();
    rerender({ ...reply, aiMoveSignal: 2, aiMove: "c5" });
    act(() => speaker.speak.mock.calls[0][2]());
    expect(result.current.status.kind).toBe("speaking");
    expect(recognizer.listen).toHaveBeenCalledOnce();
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

  it("reports a session the device refused as unavailable, holding on its notice", async () => {
    const onUnavailable = vi.fn();
    const { recognizer, result } = await setup({ onUnavailable });
    const events = recognizer.listen.mock.calls[0][1];
    await act(async () => {
      events.onProblem("unavailable");
      events.onEnd();
    });
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(result.current.status).toEqual({
      kind: "paused",
      notice: { kind: "unavailable" },
    });
  });

  it("does not report a session that only heard nothing as unavailable", async () => {
    const onUnavailable = vi.fn();
    const { silence } = await setup({ onUnavailable });
    await silence();
    expect(onUnavailable).not.toHaveBeenCalled();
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
      "Your opponent played e5",
      "en-US",
      expect.any(Function),
    );
    expect(result.current.status).toEqual({
      kind: "speaking",
      text: "Your opponent played e5",
    });
    expect(recognizer.listen).not.toHaveBeenCalled();

    await finishSpeaking();
    await act(async () => {});
    expect(recognizer.listen).toHaveBeenCalledTimes(1);
  });

  it("reads the AI's reply in English by an English voice in a Japanese app", async () => {
    languages.app = "ja";
    languages.device = ["ja-JP", "en-GB"];
    const { speaker, rerender } = await setup({ enabled: false });
    rerender({
      open: true,
      fen: START,
      enabled: true,
      autoSubmit: true,
      aiMoveSignal: 1,
      aiMove: "Nf3",
    });
    await act(async () => {});
    expect(speaker.speak).toHaveBeenCalledWith(
      "Your opponent played knight f3",
      "en-GB",
      expect.any(Function),
    );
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
