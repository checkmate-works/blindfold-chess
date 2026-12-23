import Link from 'next/link';

type Row = {
  key: string;
  label: string;
  count: number;
  /** The admin page listing what this row counts; omit when there is none. */
  href?: string;
};

/**
 * Counts as rows of label, bar and number, in the order given. Bars are
 * scaled to the largest row, so they compare the rows with each other.
 */
export function RankedCountList({ rows }: { rows: Row[] }) {
  const max = Math.max(...rows.map((r) => r.count), 1);

  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li
          key={row.key}
          className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_3rem] items-center gap-3 text-sm"
        >
          {row.href ? (
            <Link
              href={row.href}
              className="truncate underline underline-offset-4"
              title={row.label}
            >
              {row.label}
            </Link>
          ) : (
            <span className="truncate" title={row.label}>
              {row.label}
            </span>
          )}
          <span className="h-2 rounded-sm bg-secondary" aria-hidden="true">
            <span
              className="block h-2 rounded-sm"
              style={{
                width: `${(row.count / max) * 100}%`,
                backgroundColor: 'var(--color-chart-1)',
              }}
            />
          </span>
          <span className="text-right font-medium tabular-nums">
            {row.count.toLocaleString('en')}
          </span>
        </li>
      ))}
    </ul>
  );
}
