import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ONBOARDING_SCRIPT, type ScriptChoice } from "../data/script";
import {
  MENTOR_TYPING_MS,
  useOnboardingChat,
} from "../hooks/useOnboardingChat";

// A stable `t`, as react-i18next's is: the hook's effect depends on it.
const t = (key: string) => key;
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t }) }));

/** Lets the mentor type `lines` lines, one effect-scheduled timer each. */
function advance(lines: number) {
  for (let i = 0; i < lines; i++) {
    act(() => {
      vi.advanceTimersByTime(MENTOR_TYPING_MS);
    });
  }
}

/** The choice `id` of the question step `stepId`, one that leads on. */
function choiceOf(stepId: string, id: string) {
  const step = ONBOARDING_SCRIPT[stepId];
  if (step.type !== "question") throw new Error(`${stepId} is no question`);
  const choice = step.choices.find((c) => c.id === id);
  if (!choice || !("nextId" in choice)) {
    throw new Error(`${stepId} has no choice ${id} that leads on`);
  }
  return choice as ScriptChoice & { nextId: string };
}

describe("useOnboardingChat", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("greets in one line, then waits on the first question", () => {
    const { result } = renderHook(() => useOnboardingChat());
    expect(result.current.isThinking).toBe(true);
    expect(result.current.waitingFor).toBeNull();

    advance(2);

    expect(result.current.messages.map((m) => m.text)).toEqual([
      "onboarding.script.greeting",
      "onboarding.script.firstStep",
    ]);
    expect(result.current.isThinking).toBe(false);
    expect(result.current.waitingFor?.type).toBe("question");
  });

  it("echoes the chosen card with its picture on the player's bubble", () => {
    const { result } = renderHook(() => useOnboardingChat());
    advance(2);

    act(() =>
      result.current.handleChoice(choiceOf("first_step", "play"), "Play"),
    );
    advance(1);
    const endgame = choiceOf("position", "endgame");
    act(() => result.current.handleChoice(endgame, "Endgame"));

    expect(result.current.messages.at(-1)).toMatchObject({
      text: "Endgame",
      isSystem: false,
      visual: endgame.visual,
    });
    expect(endgame.visual?.kind).toBe("board");
    expect(result.current.waitingFor).toBeNull();
  });

  it("ends on the finish step the choices lead to", () => {
    const { result } = renderHook(() => useOnboardingChat());
    advance(2);
    act(() =>
      result.current.handleChoice(
        choiceOf("first_step", "practice"),
        "Practice",
      ),
    );
    advance(1);
    act(() =>
      result.current.handleChoice(
        choiceOf("practice_pick", "square-colors"),
        "Square Colors",
      ),
    );
    advance(1);

    const finish = result.current.waitingFor;
    expect(finish?.type).toBe("finish");
    expect(finish?.type === "finish" && finish.destination).toEqual({
      kind: "training",
      practice: "square-colors",
    });
    expect(result.current.messages.at(-1)?.text).toBe(
      "onboarding.script.readySquareColors",
    );
  });

  it("starts over from the greeting on restart, with an empty chat", () => {
    const { result } = renderHook(() => useOnboardingChat());
    advance(2);
    act(() =>
      result.current.handleChoice(choiceOf("first_step", "learn"), "Learn"),
    );
    advance(1);
    expect(result.current.waitingFor?.type).toBe("finish");

    act(() => result.current.restart());

    expect(result.current.messages).toEqual([]);
    expect(result.current.waitingFor).toBeNull();

    advance(2);

    expect(result.current.messages.map((m) => m.text)).toEqual([
      "onboarding.script.greeting",
      "onboarding.script.firstStep",
    ]);
    expect(result.current.waitingFor?.type).toBe("question");
  });

  it("drops the line still being typed when restarted mid-step", () => {
    const { result } = renderHook(() => useOnboardingChat());
    advance(2);
    act(() =>
      result.current.handleChoice(choiceOf("first_step", "play"), "Play"),
    );
    // The mentor is typing the position question; restart before it lands.
    act(() => result.current.restart());
    advance(2);

    expect(result.current.messages.map((m) => m.text)).toEqual([
      "onboarding.script.greeting",
      "onboarding.script.firstStep",
    ]);
  });
});
