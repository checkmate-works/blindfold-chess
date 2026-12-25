import { formatPercentChange, percentChange } from '../_lib/kpi-math';
import { AdminBadge } from './AdminBadge';

type Props = {
  current: number;
  previous: number;
  /** Read out, and shown on hover, when the previous period was empty. */
  noComparisonLabel: string;
  /** Set where growth is bad news, e.g. registrations left incomplete. */
  lowerIsBetter?: boolean;
};

/**
 * The change from the previous period as a signed percentage: green for
 * an improvement, red for the opposite, grey for no change. More is better
 * unless `lowerIsBetter` says otherwise.
 */
export function DeltaBadge({ current, previous, noComparisonLabel, lowerIsBetter = false }: Props) {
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
  const [growth, decline] = lowerIsBetter
    ? (['danger', 'success'] as const)
    : (['success', 'danger'] as const);
  const variant = label.startsWith('+') ? growth : label.startsWith('−') ? decline : 'neutral';
  return <AdminBadge variant={variant}>{label}</AdminBadge>;
}
