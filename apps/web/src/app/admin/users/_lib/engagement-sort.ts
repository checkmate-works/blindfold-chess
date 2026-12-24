/**
 * How the users list is sorted: `?sort=<key>`, plus `&dir=asc` for ascending.
 *
 * Only a list filtered by active members can be sorted, and only that list
 * shows the engagement columns. How engaged a member was means nothing
 * without a period, and the period is part of that filter. The unfiltered
 * list also shows Supabase Auth's own pages as they come, so sorting it would
 * mean reading every member first.
 *
 * A filtered list without `sort` is sorted by active days, most first, so the
 * dashboard's links to it need no sort of their own.
 */
import { ENGAGEMENT_SORT_KEYS, type EngagementSortKey } from '../../_lib/active-engagement';

export type EngagementSort = { key: EngagementSortKey; direction: 'asc' | 'desc' };

export const DEFAULT_ENGAGEMENT_SORT: EngagementSort = { key: 'activeDays', direction: 'desc' };

/** Reads the two URL values; anything unknown falls back to the default. */
export function parseEngagementSort(sort: string, dir: string): EngagementSort {
  return {
    key: ENGAGEMENT_SORT_KEYS.find((key) => key === sort) ?? DEFAULT_ENGAGEMENT_SORT.key,
    direction: dir === 'asc' ? 'asc' : 'desc',
  };
}

export function isDefaultEngagementSort({ key, direction }: EngagementSort): boolean {
  return key === DEFAULT_ENGAGEMENT_SORT.key && direction === DEFAULT_ENGAGEMENT_SORT.direction;
}

/**
 * The sort a click on the header of `key` leads to: the other direction for
 * the column already sorted by, descending for any other column.
 */
export function nextEngagementSort(
  current: EngagementSort,
  key: EngagementSortKey
): EngagementSort {
  const isReversal = current.key === key && current.direction === 'desc';
  return { key, direction: isReversal ? 'asc' : 'desc' };
}
