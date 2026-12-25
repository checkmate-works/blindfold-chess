/**
 * What the dashboard shows, as its `view` URL param spells it: the figures of
 * a selected period, which it opens on, or the totals up to now.
 */
export const DASHBOARD_VIEWS = ['period', 'summary'] as const;

export type DashboardView = (typeof DASHBOARD_VIEWS)[number];

export const DEFAULT_DASHBOARD_VIEW: DashboardView = 'period';
