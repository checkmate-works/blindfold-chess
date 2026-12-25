'use client';

import { parseAsStringLiteral, useQueryState } from 'nuqs';

import {
  DASHBOARD_VIEWS,
  DEFAULT_DASHBOARD_VIEW,
  type DashboardView,
} from '../_lib/dashboard-view';

type Props = {
  labels: Record<DashboardView, string> & {
    /** Names the switch as a whole. */
    group: string;
  };
};

/**
 * Switches the dashboard between the selected period and the totals up to now.
 * The period and the selected KPI stay in the URL meanwhile, so that switching
 * back finds them unchanged.
 */
export function DashboardViewSwitch({ labels }: Props) {
  const [view, setView] = useQueryState(
    'view',
    // Not shallow: each view is rendered, and its figures queried, on the server.
    parseAsStringLiteral(DASHBOARD_VIEWS)
      .withDefault(DEFAULT_DASHBOARD_VIEW)
      .withOptions({ shallow: false })
  );

  return (
    <div
      role="group"
      aria-label={labels.group}
      className="inline-flex rounded-md border border-border bg-secondary p-0.5"
    >
      {DASHBOARD_VIEWS.map((option) => {
        const isActive = option === view;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={isActive}
            onClick={() => setView(option)}
            className={`h-8 rounded px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isActive
                ? 'bg-card text-[var(--color-chart-1)] shadow-sm'
                : 'text-secondary-foreground hover:bg-background'
            }`}
          >
            {labels[option]}
          </button>
        );
      })}
    </div>
  );
}
