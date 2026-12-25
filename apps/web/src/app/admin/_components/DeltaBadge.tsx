import {
  formatPercentChange,
  formatPointChange,
  percentChange,
  pointChange,
} from '../_lib/kpi-math';
import { AdminBadge } from './AdminBadge';

type Props = {
  /** `null` only for a rate with nothing to take a share of. */
  current: number | null;
  previous: number | null;
  /** The figures are ratios (0 to 1): show the difference in points. */
  isRate?: boolean;
  /** Read out, and shown on hover, when the previous period was empty. */
  noComparisonLabel: string;
  /** Set where growth is bad news, e.g. registrations left incomplete. */
  lowerIsBetter?: boolean;
};

/**
 * The change from the previous period as a signed percentage, or in percentage
 * points for a rate: green for an improvement, red for the opposite, grey for
 * no change. More is better unless `lowerIsBetter` says otherwise.
 */
export function DeltaBadge({
  current,
  previous,
  isRate = false,
  noComparisonLabel,
  lowerIsBetter = false,
}: Props) {
  const change = isRate
    ? pointChange(current, previous)
    : percentChange(current ?? 0, previous ?? 0);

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

  const label = isRate ? formatPointChange(change) : formatPercentChange(change);
  const [growth, decline] = lowerIsBetter
    ? (['danger', 'success'] as const)
    : (['success', 'danger'] as const);
  const variant = label.startsWith('+') ? growth : label.startsWith('−') ? decline : 'neutral';
  return <AdminBadge variant={variant}>{label}</AdminBadge>;
}
