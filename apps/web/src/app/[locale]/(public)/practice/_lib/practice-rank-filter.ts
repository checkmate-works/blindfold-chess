import {
  RANK_SLUGS,
  type RankSlug,
  rankForPracticeMenuType,
} from '@blindfold-chess/features/dojo-ranks';

import type { PracticeMenuType } from '@/lib/db/practice-menu-types';

/**
 * Query key carrying the rank the practice list is narrowed to
 * (`/practice?rank=5kyu`), the same key the app's practice tab takes.
 *
 * Here rather than beside the list that reads it, because the list is a
 * client module: a server component importing a plain value from one gets a
 * client reference instead of the string.
 */
export const PRACTICE_RANK_PARAM = 'rank';

/**
 * The ranks the practice list offers a chip for: those at least one of
 * `menuTypes` belongs to, lowest first. As in the app, 1kyu and 1dan get
 * none — their requirements are AI games, so a chip for them could only
 * ever show an empty list.
 */
export function practiceFilterRanks(menuTypes: readonly PracticeMenuType[]): RankSlug[] {
  const present = new Set(menuTypes.map((menuType) => rankForPracticeMenuType(menuType)));
  return RANK_SLUGS.filter((rank) => present.has(rank));
}
