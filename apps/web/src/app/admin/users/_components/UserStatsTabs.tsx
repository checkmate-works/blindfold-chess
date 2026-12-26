'use client';

import { parseAsStringLiteral, useQueryState } from 'nuqs';

import { DEFAULT_STATS_CHART, STATS_CHART_IDS, type StatsChartId } from '../_lib/stats-charts';

type Props = {
  labels: Record<StatsChartId, string> & {
    /** Names the tabs as a whole. */
    group: string;
  };
};

/**
 * Chooses which distribution of the members is drawn. Only the `chart` param
 * changes, so the period and the KPI selected in the dashboard's other view
 * are kept.
 */
export function UserStatsTabs({ labels }: Props) {
  const [chart, setChart] = useQueryState(
    'chart',
    // Not shallow: the chosen chart alone is queried and rendered, on the server.
    parseAsStringLiteral(STATS_CHART_IDS)
      .withDefault(DEFAULT_STATS_CHART)
      .withOptions({ shallow: false })
  );

  return (
    <div
      role="group"
      aria-label={labels.group}
      className="flex gap-1 overflow-x-auto border-b border-border text-sm"
    >
      {STATS_CHART_IDS.map((id) => {
        const isSelected = id === chart;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => setChart(id)}
            className={`whitespace-nowrap border-b-2 px-4 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
              isSelected
                ? 'border-[var(--color-chart-1)] font-medium text-[var(--color-chart-1)]'
                : 'border-transparent text-muted-foreground hover:bg-secondary'
            }`}
          >
            {labels[id]}
          </button>
        );
      })}
    </div>
  );
}
