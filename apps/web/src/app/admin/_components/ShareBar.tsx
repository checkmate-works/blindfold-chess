/**
 * The bar of a dashboard list's row, filled to `percent` (0 to 100). Hidden
 * from screen readers: the row has the figure in text beside it.
 */
export function ShareBar({ percent }: { percent: number }) {
  return (
    <span className="h-2 rounded-sm bg-secondary" aria-hidden="true">
      <span
        className="block h-2 rounded-sm"
        style={{ width: `${percent}%`, backgroundColor: 'var(--color-chart-1)' }}
      />
    </span>
  );
}
