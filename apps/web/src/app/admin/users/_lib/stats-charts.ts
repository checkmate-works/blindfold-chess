import type { AdminUserFilters } from './filters';

/**
 * The charts of the user stats page, in tab order. Each is one tab, chosen by
 * the `chart` URL param; the first is shown when the param is absent or not
 * one of these.
 */
export const STATS_CHART_IDS = ['country', 'rank', 'level', 'streak', 'signup-method'] as const;

export type StatsChartId = (typeof STATS_CHART_IDS)[number];

export const DEFAULT_STATS_CHART: StatsChartId = STATS_CHART_IDS[0];

/**
 * The `/admin/users/stats` URL showing `chart`, keeping the population
 * filters the stats page accepts (status, signup method, signup platform) so
 * switching tabs does not reset them. The default chart is left out of the
 * query string, so the bare page URL stays canonical.
 */
export function buildUserStatsHref(
  chart: StatsChartId,
  filters: Pick<AdminUserFilters, 'statusFilter' | 'providerFilter' | 'platformFilter'>
): string {
  const params = new URLSearchParams();
  if (chart !== DEFAULT_STATS_CHART) params.set('chart', chart);
  if (filters.statusFilter) params.set('status', filters.statusFilter);
  if (filters.providerFilter) params.set('provider', filters.providerFilter);
  if (filters.platformFilter) params.set('platform', filters.platformFilter);
  const query = params.toString();
  return query ? `/admin/users/stats?${query}` : '/admin/users/stats';
}
