import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VOICE_HELP_PAGES } from "./help-examples";
import type { SpeechEvents, SpeechRecognizer } from "./speech-recognizer";
import { recognitionLanguage, useVoiceMoveInput } from "./useVoiceMoveInput";

const ready = vi.hoisted(() => vi.fn());
const i18n = vi.hoisted(() => ({ language: "en" }));
vi.mock("../../lib/haptics", () => ({ microphoneReadyHaptics: ready }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n }),
}));
vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageTag: "en-GB" }],
}));
vi.mock("./speech-recognizer", () => ({ getSpeechRecognizer: () => null }));

afterEach(() => {
  vi.useRealTimers();
  ready.mockClear();
  i18n.language = "en";
});

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
// Knights on b1 and f3 can both reach d2.
const TWO_KNIGHTS = "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1";

/** A recognizer the test speaks for. */
function fakeRecognizer(
  overrides: { granted?: boolean; hasModel?: boolean } = {},
) {
  let events: SpeechEvents | null = null;
  const stop = vi.fn(() => {
    events = null;
  });
  const recognizer = {
    requestMicrophonePermission: vi.fn(async () => ({
      granted: overrides.granted ?? true,
      canAskAgain: false,
    })),
    hasOnDeviceModel: vi.fn(async () => overrides.hasModel ?? true),
    downloadOnDeviceModel: vi.fn(),
    supportsOnDeviceRecognition: () => true,
    listen: vi.fn((_options, given: SpeechEvents) => {
      events = given;
      return stop;
    }),
    pendingRelease: vi.fn<SpeechRecognizer["pendingRelease"]>(),
    abort: vi.fn(),
  } satisfies SpeechRecognizer;
  return {
    recognizer,
    stop,
    /** Ends the utterance with these transcripts, as the device does. */
    say: (...transcripts: string[]) =>
      act(() => {
        const current = events;
        current?.onTranscripts(transcripts, true);
        current?.onEnd();
      }),
    fail: (problem: Parameters<SpeechEvents["onProblem"]>[0]) =>
      act(() => {
        const current = events;
        current?.onProblem(problem);
        current?.onEnd();
      }),
  };
}

function setup(
  fake = fakeRecognizer(),
  props: { fen?: string; enabled?: boolean; stopOnNotice?: boolean } = {},
) {
  const onMove = vi.fn();
  const onUnsureMove = vi.fn();
  const onNotice = vi.fn();
  const hook = renderHook(
    (p: { fen: string; enabled: boolean }) =>
      useVoiceMoveInput({
        ...p,
        onMove,
        onUnsureMove,
        onNotice,
        recognizer: fake.recognizer,
      }),
    { initialProps: { fen: START, enabled: true, ...props } },
  );
  const tap = () => act(async () => hook.result.current.toggle());
  return { ...hook, ...fake, onMove, onUnsureMove, onNotice, tap };
}

describe("useVoiceMoveInput", () => {
  it.each([
    ["Nbd2", "ナイト ビー", "D2"],
    ["R1a3", "ルーク ワン", "A3"],
    ["Nd2e4", "ナイト D2", "E4"],
    ["Nbd2", "ナイト", "BD2"],
    ["Nfd2", "F3", "D2"],
  ])("joins a split origin for %s", async (san, start, end) => {
    i18n.language = "ja";
    const fen =
      VOICE_HELP_PAGES.flatMap((page) => page.examples).find(
        (e) => e.san === san,
      )?.fen ?? TWO_KNIGHTS;
    const { tap, recognizer, onMove, onNotice, say } = setup(fakeRecognizer(), {
      fen,
      stopOnNotice: true,
    });
    await tap();
    act(() => recognizer.listen.mock.calls[0][1].onTranscripts([start], true));
    expect(onNotice).not.toHaveBeenCalled();
    say(end);
    expect(onMove).toHaveBeenCalledExactlyOnceWith(san);
  });

  it("does not attach an unrelated destination to an origin", async () => {
    const { tap, recognizer, onMove, say } = setup(fakeRecognizer(), {
      fen: TWO_KNIGHTS,
    });
    await tap();
    act(() =>
      recognizer.listen.mock.calls[0][1].onTranscripts(["knight b"], true),
    );
    say("king h1");
    expect(onMove).toHaveBeenCalledExactlyOnceWith("Kh1");
  });

  it("forgets an incomplete origin after the retry prompt", async () => {
    vi.useFakeTimers();
    const { tap, recognizer, onMove, onNotice, say } = setup(fakeRecognizer(), {
      fen: TWO_KNIGHTS,
    });
    await tap();
    act(() =>
      recognizer.listen.mock.calls[0][1].onTranscripts(["knight b"], true),
    );
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(onNotice).toHaveBeenCalledOnce();
    say("d2");
    expect(onMove).not.toHaveBeenCalled();
  });

  const promotion = "7k/4P3/8/8/8/8/8/4K3 w - - 0 1";

  it.each([true, false])(
    "joins a split Japanese promotion (practice %s)",
    async (stopOnNotice) => {
      i18n.language = "ja";
      const { tap, recognizer, onMove, onNotice, say } = setup(
        fakeRecognizer(),
        { fen: promotion, stopOnNotice },
      );
      await tap();
      const events = recognizer.listen.mock.calls[0][1];
      act(() => events.onTranscripts(["e8"], true));
      expect(onNotice).not.toHaveBeenCalled();
      expect(recognizer.abort).not.toHaveBeenCalled();
      act(() => events.onTranscripts(["クイーン"], false));
      say("クイーン");
      expect(onMove).toHaveBeenCalledExactlyOnceWith("e8=Q+");
      expect(onNotice).not.toHaveBeenCalled();
    },
  );

  it("allows a revised whole promotion and a different move", async () => {
    const { tap, recognizer, onMove, say } = setup(fakeRecognizer(), {
      fen: promotion,
    });
    await tap();
    act(() => recognizer.listen.mock.calls[0][1].onTranscripts(["e8"], false));
    say("e8 knight");
    expect(onMove).toHaveBeenCalledWith("e8=N");
    await tap();
    act(() => recognizer.listen.mock.calls[1][1].onTranscripts(["e8"], true));
    say("king d1");
    expect(onMove).toHaveBeenLastCalledWith("Kd1");
  });

  it("reports a missing promotion piece once and stops practice after the grace period", async () => {
    vi.useFakeTimers();
    const { tap, recognizer, onNotice, onMove } = setup(fakeRecognizer(), {
      fen: promotion,
      stopOnNotice: true,
    });
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onTranscripts(["e8"], true));
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(recognizer.abort).toHaveBeenCalledOnce();
    act(() => events.onEnd());
    expect(onNotice).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "ambiguous" }),
    );
    expect(onMove).not.toHaveBeenCalled();
  });

  it("offers nothing where the device has no recognizer", () => {
    const { result } = renderHook(() =>
      useVoiceMoveInput({
        fen: START,
        enabled: true,
        onMove: vi.fn(),
        onUnsureMove: vi.fn(),
        onNotice: vi.fn(),
      }),
    );
    expect(result.current.available).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.listening).toBe(false);
  });

  it("listens after a tap, in the device's variant of the app language", async () => {
    const { result, recognizer, tap } = setup();
    expect(result.current.available).toBe(true);
    await tap();
    expect(result.current.listening).toBe(false);
    expect(ready).not.toHaveBeenCalled();
    act(() => recognizer.listen.mock.calls[0][1].onStart());
    expect(ready).toHaveBeenCalledOnce();
    expect(result.current.listening).toBe(true);
    expect(recognizer.listen).toHaveBeenCalledWith(
      expect.objectContaining({ lang: "en-GB" }),
      expect.anything(),
    );
  });

  it("hands over the one legal move that was said and stops listening", async () => {
    const { result, onMove, onNotice, tap, say } = setup();
    await tap();
    say("night F3");
    expect(onMove).toHaveBeenCalledWith("Nf3");
    expect(onNotice).not.toHaveBeenCalled();
    expect(result.current.listening).toBe(false);
  });

  it("allows an interim pawn move to be corrected and accepts a stable move once", async () => {
    vi.useFakeTimers();
    const { recognizer, tap, onNotice, onMove } = setup();
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onTranscripts(["Nights"], false));
    act(() => events.onTranscripts(["c3"], false));
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(onMove).not.toHaveBeenCalled();
    act(() => events.onTranscripts(["knight c3"], false));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(recognizer.abort).toHaveBeenCalledOnce();
    act(() => events.onTranscripts(["c3"], true));
    act(() => events.onEnd());
    expect(onMove).toHaveBeenCalledExactlyOnceWith("Nc3");
    expect(onNotice).not.toHaveBeenCalled();
  });

  it.each([
    ["f3", 600],
    ["e4", 300],
    ["pawn f3", 300],
  ] as const)("allows the correction window for %s", async (said, ms) => {
    vi.useFakeTimers();
    const { recognizer, tap, onMove } = setup();
    await tap();
    act(() => recognizer.listen.mock.calls[0][1].onTranscripts([said], false));
    act(() => {
      vi.advanceTimersByTime(ms - 1);
    });
    expect(onMove).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(said.slice(-2));
  });

  it("waits for conflicting hypotheses to resolve", async () => {
    vi.useFakeTimers();
    const { recognizer, tap, onMove, say } = setup();
    await tap();
    act(() =>
      recognizer.listen.mock.calls[0][1].onTranscripts(["e4", "d4"], false),
    );
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(onMove).not.toHaveBeenCalled();
    say("d4");
    expect(onMove).toHaveBeenCalledExactlyOnceWith("d4");
  });

  it("holds conflicting interim results when the recognizer ends without a final", async () => {
    const { recognizer, tap, onMove, onUnsureMove } = setup();
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onTranscripts(["e4", "a4"], false));
    act(() => events.onEnd());
    expect(onMove).not.toHaveBeenCalled();
    expect(onUnsureMove).toHaveBeenCalledExactlyOnceWith("e4");
  });

  it("hands over an unsure move apart, and only once it is final", async () => {
    vi.useFakeTimers();
    const { recognizer, tap, onMove, onUnsureMove } = setup();
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onTranscripts(["nine f3"], false));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onUnsureMove).not.toHaveBeenCalled();
    act(() => events.onTranscripts(["nine f3"], true));
    expect(onUnsureMove).toHaveBeenCalledExactlyOnceWith("f3");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("hands over an unsure interim when the session ends without a final", async () => {
    const { recognizer, tap, onMove, onUnsureMove } = setup();
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onTranscripts(["nine f3"], false));
    act(() => events.onEnd());
    expect(onUnsureMove).toHaveBeenCalledExactlyOnceWith("f3");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("shows the words of the utterance in progress, until it is answered", async () => {
    const { recognizer, tap, result } = setup();
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    expect(result.current.heard).toBeNull();
    act(() => events.onTranscripts(["", "bish"], false));
    expect(result.current.heard).toBe("bish");
    act(() => events.onTranscripts(["bishop z9"], true));
    expect(result.current.heard).toBeNull();
    act(() => events.onTranscripts(["kni"], false));
    expect(result.current.heard).toBe("kni");
    await tap();
    expect(result.current.heard).toBeNull();
  });

  it("passes the input level on while it listens, and silence once it stops", async () => {
    const { recognizer, tap, result } = setup();
    const levels: number[] = [];
    const unsubscribe = result.current.subscribeVolume((l) => levels.push(l));
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onVolume(0.6));
    await tap();
    act(() => events.onVolume(0.9));
    expect(levels).toEqual([0.6, 0]);
    unsubscribe();
    await tap();
    act(() => recognizer.listen.mock.calls[1][1].onVolume(0.3));
    expect(levels).toEqual([0.6, 0]);
  });

  it("discards pending guesses and late readiness after cancellation", async () => {
    vi.useFakeTimers();
    const { recognizer, tap, onMove, result } = setup();
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    act(() => events.onTranscripts(["e4"], false));
    await tap();
    act(() => events.onStart());
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.listening).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("reads Japanese alternatives without treating partial fragments as misses", async () => {
    i18n.language = "ja";
    const { recognizer, tap, onMove, onNotice } = setup();
    await tap();
    const [options, events] = recognizer.listen.mock.calls[0];
    expect(options.lang).toBe("ja-JP");
    act(() => events.onTranscripts(["Nights"], false));
    act(() => events.onTranscripts(["シーズ", "ナイトシースリー"], true));
    expect(onMove).toHaveBeenCalledExactlyOnceWith("Nc3");
    expect(onNotice).not.toHaveBeenCalled();
  });

  it("says what was heard when it does not read as a move", async () => {
    const { onMove, onNotice, tap, say } = setup();
    await tap();
    say("hello there");
    expect(onMove).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalledWith({
      kind: "not-recognized",
      heard: "hello there",
    });
  });

  it("says that a move cannot be played, apart from not reading one", async () => {
    const { onMove, onNotice, tap, say } = setup();
    await tap();
    say("Knight f6");
    expect(onMove).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalledWith({
      kind: "illegal-move",
      heard: "Knight f6",
    });
  });

  it("lists the moves when what was said fits several", async () => {
    const { onNotice, tap, say } = setup(fakeRecognizer(), {
      fen: TWO_KNIGHTS,
    });
    await tap();
    say("knight d2");
    expect(onNotice).toHaveBeenCalledWith({
      kind: "ambiguous",
      candidates: expect.arrayContaining(["Nbd2", "Nfd2"]),
    });
  });

  it("passes on the recognizer's problem, and silence as not heard", async () => {
    const { onNotice, tap, say, fail } = setup();
    await tap();
    fail("unavailable");
    expect(onNotice).toHaveBeenLastCalledWith({ kind: "unavailable" });
    await tap();
    say("");
    expect(onNotice).toHaveBeenLastCalledWith({ kind: "not-heard" });
  });

  it("does not listen without the microphone permission", async () => {
    const { result, recognizer, onNotice, tap } = setup(
      fakeRecognizer({ granted: false }),
    );
    await tap();
    expect(recognizer.listen).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalledWith({ kind: "permission-denied" });
    expect(result.current.listening).toBe(false);
  });

  it("opens the model download instead of listening when the model is missing", async () => {
    const { recognizer, onNotice, tap } = setup(
      fakeRecognizer({ hasModel: false }),
    );
    await tap();
    expect(recognizer.downloadOnDeviceModel).toHaveBeenCalledWith("en-GB");
    expect(recognizer.listen).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalledWith({ kind: "model-missing" });
  });

  it("stops on a second tap", async () => {
    const { result, recognizer, stop, tap } = setup();
    await tap();
    await tap();
    expect(stop).toHaveBeenCalled();
    expect(recognizer.abort).toHaveBeenCalled();
    expect(result.current.listening).toBe(false);
  });

  it("stops when the position changes, and ignores what comes after", async () => {
    const { result, recognizer, onMove, rerender, tap } = setup();
    await tap();
    const events = recognizer.listen.mock.calls[0][1];
    rerender({ fen: AFTER_E4, enabled: false });
    expect(recognizer.abort).toHaveBeenCalled();
    expect(result.current.listening).toBe(false);
    act(() => events.onTranscripts(["e5"], true));
    expect(onMove).not.toHaveBeenCalled();
  });

  it("stops when the screen goes away", async () => {
    const { recognizer, unmount, tap } = setup();
    await tap();
    unmount();
    expect(recognizer.abort).toHaveBeenCalled();
  });

  it("does not start while the player cannot move", async () => {
    const { recognizer, tap } = setup(fakeRecognizer(), { enabled: false });
    await tap();
    expect(recognizer.requestMicrophonePermission).not.toHaveBeenCalled();
  });
});

describe("recognitionLanguage", () => {
  it("takes the device's variant of the app language", () => {
    expect(recognitionLanguage("es", ["en-US", "es-MX"])).toBe("es-MX");
  });

  it("falls back to a default where the device speaks another language", () => {
    expect(recognitionLanguage("ja", ["en-US"])).toBe("ja-JP");
    expect(recognitionLanguage("pt-BR", [])).toBe("pt-BR");
  });
});
