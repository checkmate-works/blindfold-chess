import { CHALLENGE_TIME_LIMIT } from "../practice-registry/challenge-rules";

/**
 * How many questions one attempt is generated with, for a module whose
 * mean-thinking-time floor is `minMeanThinkMs`.
 *
 * At the floor a run fits at most `CHALLENGE_TIME_LIMIT / minMeanThinkMs`
 * answers (anything faster is refused anyway); 10 more keep an honest run
 * near the floor from running out of questions.
 */
export function maxQuestionsFor(minMeanThinkMs: number): number {
  return Math.ceil((CHALLENGE_TIME_LIMIT * 1000) / minMeanThinkMs) + 10;
}
