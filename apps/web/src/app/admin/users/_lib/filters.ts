/**
 * Admin users page filter types and URL-building helpers.
 *
 * All filters are grouped into a single `AdminUserFilters` object so
 * they can be passed around as a unit instead of threading separate
 * props through every sub-component.
 */
import { type EngagementSort, isDefaultEngagementSort } from './engagement-sort';

export type AdminUserFilters = {
  statusFilter: string;
  countryFilter: string;
  rankFilter: string;
  /** A level bucket id (`LEVEL_BUCKET_ORDER`), or '' for no filter. */
  levelFilter: string;
  /** A current-streak band id (`STREAK_BUCKETS`), or '' for no filter. */
  streakFilter: string;
  providerFilter: string;
  /** A signup platform bucket (`SIGNUP_PLATFORM_BUCKETS`), or '' for no filter. */
  platformFilter: string;
  /** Members active in a period and region (`formatActiveMembersFilter`), or '' for no filter. */
  activeFilter: string;
  usernameFilter: string;
};

/**
 * The "no filter applied" baseline. Useful as the default in tests and
 * anywhere a single filter override needs to be expressed (`{ ...EMPTY_ADMIN_USER_FILTERS, statusFilter: 'banned' }`).
 */
export const EMPTY_ADMIN_USER_FILTERS: AdminUserFilters = {
  statusFilter: '',
  countryFilter: '',
  rankFilter: '',
  levelFilter: '',
  streakFilter: '',
  providerFilter: '',
  platformFilter: '',
  activeFilter: '',
  usernameFilter: '',
};

/** Whether any filter is set. */
export function hasUserFilter(filters: AdminUserFilters): boolean {
  return Object.values(filters).some(Boolean);
}

/**
 * Build the `/admin/users?...` URL for a given filter set and page number.
 * Empty filter values are omitted from the resulting query string so the
 * URL stays clean.
 *
 * `sort` is a parameter of its own because it narrows nothing: which members
 * match, and the cached population keyed by the filters, do not depend on it.
 * It is written only when it changes the list, that is with an active members
 * filter and when it is not the default sort.
 */
export function buildAdminUsersHref(
  filters: AdminUserFilters,
  page: number,
  sort?: EngagementSort
): string {
  const params = new URLSearchParams();
  params.set('page', String(page));
  if (filters.statusFilter) params.set('status', filters.statusFilter);
  if (filters.countryFilter) params.set('country', filters.countryFilter);
  if (filters.rankFilter) params.set('rank', filters.rankFilter);
  if (filters.levelFilter) params.set('level', filters.levelFilter);
  if (filters.streakFilter) params.set('streak', filters.streakFilter);
  if (filters.providerFilter) params.set('provider', filters.providerFilter);
  if (filters.platformFilter) params.set('platform', filters.platformFilter);
  if (filters.activeFilter) params.set('active', filters.activeFilter);
  if (filters.usernameFilter) params.set('username', filters.usernameFilter);
  if (sort && filters.activeFilter && !isDefaultEngagementSort(sort)) {
    params.set('sort', sort.key);
    if (sort.direction === 'asc') params.set('dir', 'asc');
  }
  return `/admin/users?${params.toString()}`;
}
