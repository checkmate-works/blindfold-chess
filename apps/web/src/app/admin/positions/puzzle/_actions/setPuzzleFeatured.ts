'use server';

import type { ActionResult } from '@/lib/action-types';
import { expireDailyPuzzle } from '@/lib/cache-expire';

import { setPositionFeatured } from '../../_lib/set-position-featured';

/**
 * Add or remove a puzzle from the featured pool (`featured_puzzles`), which
 * is also the Daily Puzzle's pool — hence the cache tag on success.
 */
export async function setPuzzleFeatured(id: string, featured: boolean): Promise<ActionResult> {
  const result = await setPositionFeatured('puzzle', id, featured);
  if (!('error' in result)) {
    expireDailyPuzzle();
  }
  return result;
}
