import { useState, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  ONBOARDING_SCRIPT,
  ONBOARDING_START_ID,
  type ChoiceVisual,
  type ScriptChoice,
  type ScriptStep,
} from "../data/script";

export type ChatMessage = {
  id: string;
  text: string;
  isSystem: boolean;
  /**
   * The picture of the item the player chose, on the player's bubble: the
   * cards disappear once answered, so the answer keeps a small copy of what
   * was picked.
   */
  visual?: ChoiceVisual;
};

/**
 * How long the typing indicator shows before each of the mentor's lines.
 * Long enough to read as someone typing, short enough that the opening
 * lines, which play on their own, do not keep the player waiting.
 */
export const MENTOR_TYPING_MS = 700;

/**
 * Plays the onboarding script as a chat. Statements follow each other on
 * their own; the player acts only on a question (a choice) and on the
 * finish step (its button, through the screen). `waitingFor` says which of
 * the two the screen should offer, and is `null` while the mentor is typing.
 *
 * Only choices that lead to another step come through `handleChoice`; a
 * choice that carries a `destination` ends the chat, and the screen hands
 * it straight to its `onComplete`.
 */
export const useOnboardingChat = () => {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentStepId, setCurrentStepId] = useState(ONBOARDING_START_ID);
  const [isThinking, setIsThinking] = useState(true);

  const currentStep: ScriptStep | undefined = ONBOARDING_SCRIPT[currentStepId];

  useEffect(() => {
    if (!currentStep) return;

    setIsThinking(true);
    const timer = setTimeout(() => {
      // Messages are append-only, so `prev.length` is a collision-free id.
      // (Date.now() was not: a user bubble and the system reply produced in
      // the same millisecond shared a React key.)
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${prev.length}`,
          text: t(currentStep.textKey),
          isSystem: true,
        },
      ]);
      if (currentStep.type === "statement") {
        setCurrentStepId(currentStep.nextId);
      } else {
        setIsThinking(false);
      }
    }, MENTOR_TYPING_MS);

    return () => clearTimeout(timer);
  }, [currentStep, t]);

  /**
   * Echoes the chosen card as the player's bubble (`label`, already
   * translated, with the card's picture) and moves on to its step.
   */
  const handleChoice = useCallback(
    (choice: ScriptChoice & { nextId: string }, label: string) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${prev.length}`,
          text: label,
          isSystem: false,
          visual: choice.visual,
        },
      ]);
      // Typing starts with the step, not one render later in the effect:
      // until then the new step would count as answerable, and its cards or
      // the finish bar would flash in for a frame ahead of the mentor's line.
      setIsThinking(true);
      setCurrentStepId(choice.nextId);
    },
    [],
  );

  /**
   * Plays the chat again from the greeting, for "choose something else"
   * under the finish button. The cards move on at a single tap, so without
   * it a mistaken tap could only be undone by skipping onboarding
   * altogether; the greeting is one line, so starting over costs a moment.
   * It is offered only on the finish step, where no mentor line is pending;
   * a timer still running would belong to the step being left, and the
   * effect's cleanup cancels it when the step id changes.
   */
  const restart = useCallback(() => {
    setMessages([]);
    setIsThinking(true);
    setCurrentStepId(ONBOARDING_START_ID);
  }, []);

  const waitingFor =
    isThinking || !currentStep || currentStep.type === "statement"
      ? null
      : currentStep;

  return { messages, isThinking, waitingFor, handleChoice, restart };
};
