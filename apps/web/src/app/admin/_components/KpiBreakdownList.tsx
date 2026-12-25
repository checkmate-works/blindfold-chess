import Link from 'next/link';

import type { PeriodTotals } from '../_lib/kpi-math';
import { DeltaBadge } from './DeltaBadge';

export type KpiBreakdownRow = PeriodTotals & {
  key: string;
  label: string;
  /** The admin page listing what this row counts; omit when there is none. */
  href?: string;
  /** Set where growth is bad news; colours the change accordingly. */
  lowerIsBetter?: boolean;
};

type Props = {
  rows: KpiBreakdownRow[];
  noComparisonLabel: string;
  noDataLabel: string;
};

/**
 * What a KPI's figure for the period is made of, largest first, each row with
 * its change from the previous period. Bars are scaled to the largest row, so
 * they compare the rows with each other, not with the total.
 */
export function KpiBreakdownList({ rows, noComparisonLabel, noDataLabel }: Props) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{noDataLabel}</p>;
  }

  const sorted = [...rows].sort((a, b) => b.total - a.total);
  const max = Math.max(...sorted.map((r) => r.total), 1);

  return (
    <ul className="space-y-3">
      {sorted.map((row) => (
        <li
          key={row.key}
          className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_4rem_4.5rem] items-center gap-3 text-sm"
        >
          {row.href ? (
            <Link href={row.href} className="truncate underline underline-offset-4">
              {row.label}
            </Link>
          ) : (
            <span className="truncate text-muted-foreground">{row.label}</span>
          )}
          <span className="h-2 rounded-sm bg-secondary" aria-hidden="true">
            <span
              className="block h-2 rounded-sm"
              style={{
                width: `${(row.total / max) * 100}%`,
                backgroundColor: 'var(--color-chart-1)',
              }}
            />
          </span>
          <span className="text-right font-medium tabular-nums">
            {row.total.toLocaleString('en')}
          </span>
          <span className="text-right">
            <DeltaBadge
              current={row.total}
              previous={row.previousTotal}
              noComparisonLabel={noComparisonLabel}
              lowerIsBetter={row.lowerIsBetter}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
