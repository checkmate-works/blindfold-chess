import { formatPercentChange, percentChange } from '../_lib/kpi-math';
import { AdminBadge } from './AdminBadge';

type Props = {
  current: number;
  previous: number;
  /** Read out, and shown on hover, when the previous period was empty. */
  noComparisonLabel: string;
};

/**
 * The change from the previous period as a signed percentage: green for
 * growth, red for decline, grey for no change. Every metric on the dashboard
 * is one where more is better, so the colour needs no per-metric direction.
 */
export function DeltaBadge({ current, previous, noComparisonLabel }: Props) {
  const change = percentChange(current, previous);

  if (change === null) {
    return (
      <span title={noComparisonLabel}>
        <AdminBadge variant="neutral">
          <span aria-hidden="true">—</span>
          <span className="sr-only">{noComparisonLabel}</span>
        </AdminBadge>
      </span>
    );
  }

  const label = formatPercentChange(change);
  const variant = label.startsWith('+') ? 'success' : label.startsWith('−') ? 'danger' : 'neutral';
  return <AdminBadge variant={variant}>{label}</AdminBadge>;
}
