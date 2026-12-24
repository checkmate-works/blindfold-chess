import Link from 'next/link';

import type { EngagementSortKey } from '../../_lib/active-engagement';
import { type EngagementSort, nextEngagementSort } from '../_lib/engagement-sort';
import { type AdminUserFilters, buildAdminUsersHref } from '../_lib/filters';

type Props = {
  column: EngagementSortKey;
  /** The column's name. */
  label: string;
  /** "Sort by {column}", the link's accessible name. */
  sortByLabel: string;
  filters: AdminUserFilters;
  /** The sort the list is in now. */
  sort: EngagementSort;
  align?: 'left' | 'right';
};

/**
 * A column name that sorts the users list by that column, from its first
 * page: the members of the current page are elsewhere in the new order.
 *
 * The direction is part of the link's accessible name. `aria-sort` is only
 * valid on the `th`, which `AdminDataTable` renders without a way to pass
 * attributes to it.
 */
export function SortableHeader({
  column,
  label,
  sortByLabel,
  filters,
  sort,
  align = 'left',
}: Props) {
  const arrow = sort.key === column ? (sort.direction === 'asc' ? '▲' : '▼') : null;

  return (
    <Link
      href={buildAdminUsersHref(filters, 1, nextEngagementSort(sort, column))}
      aria-label={arrow ? `${sortByLabel} ${arrow}` : sortByLabel}
      className={`block whitespace-nowrap underline underline-offset-4 ${align === 'right' ? 'text-right' : ''}`}
    >
      {label}
      {arrow && (
        <span aria-hidden="true" className="ml-1 inline-block">
          {arrow}
        </span>
      )}
    </Link>
  );
}
