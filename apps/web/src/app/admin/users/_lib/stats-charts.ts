import { type AdminUserFilters, EMPTY_ADMIN_USER_FILTERS } from './filters';

/**
 * The distribution charts under Users on the dashboard's summary, in tab
 * order. Each is one tab, chosen by the `chart` URL param; the first is shown
 * when the param is absent or not one of these.
 */
export const STATS_CHART_IDS = ['country', 'rank', 'level', 'streak'] as const;

export type StatsChartId = (typeof STATS_CHART_IDS)[number];

export const DEFAULT_STATS_CHART: StatsChartId = STATS_CHART_IDS[0];

/**
 * Whom the charts count: members who completed registration and are neither
 * banned nor deleted. An account that never got that far has no country, rank
 * or Exp, and would only swell the "unknown" and "none" bars. A bar click
 * passes the same filter to the users list, so the list has as many members
 * as the bar counted.
 */
export const STATS_POPULATION: AdminUserFilters = {
  ...EMPTY_ADMIN_USER_FILTERS,
  statusFilter: 'active',
};

/** The dashboard's summary, scrolled to its Users panel. */
export const USER_STATS_HREF = '/admin?view=summary#summary-users';
