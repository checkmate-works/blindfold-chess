import { getTranslations } from 'next-intl/server';

import { formatShare } from '../_lib/kpi-math';
import { buildChallengePlatformNames } from '../_lib/kpi-names';
import { type ChallengePlatformCounts, sumAttempts } from '../_lib/queries';
import { AdminDataTable } from './AdminDataTable';

/**
 * Challenge attempts per platform: started, finished and recorded, with a
 * total. Two rows say what is not known rather than hiding it: "App (OS
 * unknown)" and "Not tracked". What each platform value means is on
 * `challengeAttempts.platform` (`@/lib/db/schema/rankings`).
 */
export async function ChallengePlatformTable({ rows }: { rows: ChallengePlatformCounts[] }) {
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const names = buildChallengePlatformNames(t);
  const total = sumAttempts(rows);

  return (
    <div className="space-y-4">
      <AdminDataTable
        headers={[
          t('challengePlatformStats.columns.platform'),
          t('challengePlatformStats.columns.started'),
          t('challengePlatformStats.columns.share'),
          t('challengePlatformStats.columns.finished'),
          t('challengePlatformStats.columns.finishRate'),
          t('challengePlatformStats.columns.recorded'),
        ]}
        items={[...rows, { platform: null, ...total }]}
        emptyMessage={null}
        renderRow={(row) => (
          <tr
            key={row.platform ?? 'total'}
            className={`border-t border-border ${row.platform ? '' : 'font-medium'}`}
          >
            <td className="px-4 py-3">
              {row.platform ? names[row.platform] : t('challengePlatformStats.total')}
            </td>
            <td className="px-4 py-3 tabular-nums">{row.started.toLocaleString('en')}</td>
            <td className="px-4 py-3 tabular-nums">
              {(row.platform && formatShare(row.started, total.started)) ?? '—'}
            </td>
            <td className="px-4 py-3 tabular-nums">{row.finished.toLocaleString('en')}</td>
            <td className="px-4 py-3 tabular-nums">
              {formatShare(row.finished, row.started) ?? '—'}
            </td>
            <td className="px-4 py-3 tabular-nums">{row.recorded.toLocaleString('en')}</td>
          </tr>
        )}
      />
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>{t('challengePlatformStats.notes.finished')}</li>
        <li>{t('challengePlatformStats.notes.unfinished')}</li>
        <li>{t('challengePlatformStats.notes.appUnknown')}</li>
        <li>{t('challengePlatformStats.notes.untracked')}</li>
      </ul>
    </div>
  );
}
