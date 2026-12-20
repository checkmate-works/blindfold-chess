import type { UgcSourceTotals } from '../_lib/queries';
import { DeltaBadge } from './DeltaBadge';

type Props = {
  rows: UgcSourceTotals[];
  /** Map of UGC source identifier → human-readable name. Falls back to the identifier. */
  sourceLabels: Record<string, string>;
  noComparisonLabel: string;
};

/**
 * Which kinds of content the period's UGC posts were, largest first, each
 * with its change from the previous period. Bars are scaled to the largest
 * source, so they compare the sources with each other, not with the total.
 */
export function UgcBySourceList({ rows, sourceLabels, noComparisonLabel }: Props) {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  const max = Math.max(...sorted.map((r) => r.total), 1);

  return (
    <ul className="space-y-3">
      {sorted.map((row) => (
        <li
          key={row.source}
          className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_4rem_4.5rem] items-center gap-3 text-sm"
        >
          <span className="truncate text-muted-foreground">
            {sourceLabels[row.source] ?? row.source}
          </span>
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
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
