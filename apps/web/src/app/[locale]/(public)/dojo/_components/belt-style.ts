import type { CSSProperties } from 'react';

import { BELT_TINTS, type RankSlug } from '@blindfold-chess/features/dojo-ranks';

/**
 * A belt's wash (`BELT_TINTS`, shared with the app) as CSS variables, for
 * the element whose children draw in it: the next goal's segment of the
 * ladder and the stage being worked on. Both schemes are set at once, and
 * the classes below pick one by the `dark` variant, because dark mode is a
 * class on `<html>`, not something a Server Component can read.
 */
export function beltTintVars(slug: RankSlug): CSSProperties {
  const { light, dark } = BELT_TINTS[slug];
  return {
    '--belt-tint': light.tint,
    '--belt-tint-text': light.tintText,
    '--belt-tint-pressed': light.tintPressed,
    '--belt-tint-dark': dark.tint,
    '--belt-tint-text-dark': dark.tintText,
    '--belt-tint-pressed-dark': dark.tintPressed,
  } as CSSProperties;
}

/** The wash as a background, under an ancestor carrying {@link beltTintVars}. */
export const BELT_TINT_BG_CLASSES = 'bg-[var(--belt-tint)] dark:bg-[var(--belt-tint-dark)]';

/** Text drawn on the wash: a shade of the belt that keeps 4.5:1 on it. */
export const BELT_TINT_TEXT_CLASSES =
  'text-[var(--belt-tint-text)] dark:text-[var(--belt-tint-text-dark)]';

/** The wash a pointer over the element turns it to (the app's pressed wash). */
export const BELT_TINT_HOVER_CLASSES =
  'hover:bg-[var(--belt-tint-pressed)] dark:hover:bg-[var(--belt-tint-pressed-dark)]';
