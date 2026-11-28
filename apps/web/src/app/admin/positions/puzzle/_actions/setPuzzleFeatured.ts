'use server';

import { revalidateTag } from 'next/cache';

import type { ActionResult } from '@/lib/action-types';
import { DAILY_PUZZLE_CACHE_TAG } from '@/lib/cache-tags';

import { setPositionFeatured } from '../../_lib/set-position-featured';

/**
 * Add or remove a puzzle from the featured pool (`featured_puzzles`), which
 * is also the Daily Puzzle's pool — hence the cache tag on success.
 */
export async function setPuzzleFeatured(id: string, featured: boolean): Promise<ActionResult> {
  const result = await setPositionFeatured('puzzle', id, featured);
  if (!('error' in result)) {
    revalidateTag(DAILY_PUZZLE_CACHE_TAG, { expire: 0 });
  }
  return result;
}
