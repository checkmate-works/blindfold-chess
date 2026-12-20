import type { RankJourney } from "./journey";

/** How many of a practice's challenges on one rank have been tried. */
export type PracticeProgress = {
  readonly done: number;
  readonly total: number;
};

/**
 * How far the player is through `menuType`'s part of a rank's practice
 * stage: its practice steps in `journey`, done and total.
 *
 * @description
 * The count is taken from the journey's practice steps and nothing else —
 * the same steps the rank card's "Practice n / N" counts. A practice card
 * shows it so a player sent to the practice list by "Practice 1 / 3" can
 * see which challenge is the one left; counted any other way (from best
 * scores, say), the card and the rank would show numbers that disagree.
 * One practice can own several steps: legal moves has one challenge per
 * piece on 4kyu (king, knight, bishop), so it reads "n / N", while a
 * practice with a single challenge is simply tried or not.
 *
 * Undefined when the rank asks for no challenge of the practice (an exam
 * problem only, or not at all), so the card shows nothing.
 */
export function practiceProgress(
  journey: RankJourney,
  menuType: string,
): PracticeProgress | undefined {
  const steps = journey.steps.filter(
    (step) => step.kind === "challenge" && step.menuType === menuType,
  );
  if (steps.length === 0) return undefined;
  return {
    done: steps.filter((step) => step.done).length,
    total: steps.length,
  };
}

/**
 * What a practice card shows for its progress: `"done"` is the done mark
 * ("Tried"), `"count"` a "Tried n / N" still under way.
 */
export type PracticeProgressMark =
  | { readonly kind: "done" }
  | { readonly kind: "count"; readonly done: number; readonly total: number };

/**
 * The mark both apps' practice cards draw for `progress`.
 *
 * @description
 * A single challenge shows the done mark once tried and nothing before;
 * several show "n / N" from the start, and the same done mark once every
 * one is tried — "Tried 3 / 3" reads as still under way next to cards that
 * carry the mark, when nothing is left to point the player at.
 */
export function practiceProgressMark(
  progress: PracticeProgress | undefined,
): PracticeProgressMark | undefined {
  if (progress === undefined) return undefined;
  const { done, total } = progress;
  if (done >= total) return { kind: "done" };
  if (total === 1) return undefined;
  return { kind: "count", done, total };
}
