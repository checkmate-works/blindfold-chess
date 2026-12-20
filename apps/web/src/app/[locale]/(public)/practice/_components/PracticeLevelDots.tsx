import {
  DIFFICULTY_RUNGS,
  type PracticeLevel,
  difficultyRung,
} from '@blindfold-chess/features/practice-registry';

/**
 * A difficulty band as a row of dots, one lit for Beginner through all four
 * for Expert, before the band's name on a practice card. The app's card
 * draws the same mark (`PracticeLevelLabel`).
 *
 * The dots say, as a word cannot, that the bands are a scale. A band that is
 * not on that scale — Introduction — draws the same four dots with none of
 * them lit. It first drew nothing at all, on the argument that an empty row
 * claims position zero of a scale Introduction is listed *after*; but one
 * band missing a mark every other band has reads as something forgotten,
 * and none-of-four says "before the first level", which is the reading
 * Introduction wants anyway.
 *
 * Drawn in `currentColor`, so the dots take the colour of the text they sit
 * beside. Decorative — the label next to it carries the meaning.
 */
export function PracticeLevelDots({ level }: { level: PracticeLevel }) {
  const rung = difficultyRung(level);

  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5">
      {DIFFICULTY_RUNGS.map((slot, i) => (
        <span
          key={slot}
          className={`size-1.5 rounded-full bg-current ${i <= rung ? '' : 'opacity-30'}`}
        />
      ))}
    </span>
  );
}
