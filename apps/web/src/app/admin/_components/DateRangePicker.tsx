'use client';

import { parseAsString, useQueryStates } from 'nuqs';

import { daysAgo, today, yesterday } from '../_lib/date-utils';

type Props = {
  startDate: string;
  endDate: string;
  labels: {
    from: string;
    to: string;
    yesterday: string;
    past7days: string;
    past28days: string;
    past90days: string;
  };
};

export function DateRangePicker({ startDate, endDate, labels }: Props) {
  const [, setParams] = useQueryStates(
    {
      from: parseAsString.withDefault(daysAgo(28)),
      to: parseAsString.withDefault(today()),
    },
    { shallow: false }
  );

  // There is no "today" preset on purpose: the dashboard compares a period
  // with the one before it, and a day still under way would always look like a
  // drop against a full one.
  const presets = [
    { label: labels.yesterday, from: yesterday(), to: yesterday() },
    { label: labels.past7days, from: daysAgo(7), to: today() },
    { label: labels.past28days, from: daysAgo(28), to: today() },
    { label: labels.past90days, from: daysAgo(90), to: today() },
  ];

  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor="date-from" className="text-xs font-medium text-muted-foreground">
          {labels.from}
        </label>
        <input
          id="date-from"
          type="date"
          value={startDate}
          max={endDate}
          onChange={(e) => setParams({ from: e.target.value })}
          className="h-9 min-w-0 rounded-md border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor="date-to" className="text-xs font-medium text-muted-foreground">
          {labels.to}
        </label>
        <input
          id="date-to"
          type="date"
          value={endDate}
          min={startDate}
          max={today()}
          onChange={(e) => setParams({ to: e.target.value })}
          className="h-9 min-w-0 rounded-md border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => {
          const isActive = startDate === preset.from && endDate === preset.to;

          // The active preset is drawn like the selected KPI card: the card
          // surface outlined and lettered in the chart's blue. A near-black
          // fill was the one heavy dark block on a page whose selections and
          // data are otherwise blue. The blue text clears 4.5:1 on the card
          // in both modes.
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={isActive}
              onClick={() => setParams({ from: preset.from, to: preset.to })}
              className={`h-9 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isActive
                  ? 'border-[var(--color-chart-1)] bg-card text-[var(--color-chart-1)] ring-1 ring-[var(--color-chart-1)]'
                  : 'border-border bg-secondary text-secondary-foreground hover:bg-background'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      <span className="pb-2 text-xs text-muted-foreground">UTC</span>
    </div>
  );
}
