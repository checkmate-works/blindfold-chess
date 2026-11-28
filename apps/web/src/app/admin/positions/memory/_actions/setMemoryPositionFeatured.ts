'use server';

import type { ActionResult } from '@/lib/action-types';

import { setPositionFeatured } from '../../_lib/set-position-featured';

/**
 * Add or remove a position-memory problem from the curated set
 * (`featured_memory_positions`) the mobile app lists.
 */
export async function setMemoryPositionFeatured(
  id: string,
  featured: boolean
): Promise<ActionResult> {
  return setPositionFeatured('memory', id, featured);
}
