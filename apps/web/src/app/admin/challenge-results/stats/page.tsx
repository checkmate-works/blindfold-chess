/**
 * Admin Challenge Platform Statistics (管理画面 チャレンジ プラットフォーム統計,
 * `/admin/challenge-results/stats`)
 *
 * @description
 * Each platform's share of challenges: how many attempts were started on the
 * web app, the iOS app and the Android app, how many of those reached an end,
 * and how many recorded a result. Two more rows say what is not known rather
 * than hiding it: "App (OS unknown)" for starts through the app that did not
 * say which OS, and "Not tracked" for attempts from before the platform was
 * recorded. What each value means is on `challengeAttempts.platform`
 * (`@/lib/db/schema/rankings`).
 *
 * It counts attempts, which is why it is not a chart on `/admin/users/stats`:
 * every chart there counts members.
 *
 * @flow
 * 1. Admin opens the page from the challenge results list — the table shows
 *    all attempts ever started.
 * 2. `?period=30d` / `?period=7d` narrow it to attempts started in the last
 *    30 or 7 days, which is how the share is read once "Not tracked" (all of
 *    the past) would otherwise dominate.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { createSearchParamsCache, parseAsStringLiteral } from 'nuqs/server';

import type { ChallengeAttemptPlatform } from '@/lib/challenge/attempt-platform';

import { AdminDataTable } from '../../_components/AdminDataTable';
import { AdminPageLayout } from '../../_components/AdminPageLayout';
import {
  DEFAULT_PLATFORM_STATS_PERIOD,
  PLATFORM_STATS_PERIODS,
  type PlatformStatsPeriod,
  getChallengePlatformStats,
  percentOf,
} from '../_lib/platform-stats';

const searchParamsCache = createSearchParamsCache({
  period: parseAsStringLiteral(PLATFORM_STATS_PERIODS).withDefault(DEFAULT_PLATFORM_STATS_PERIOD),
});

const PLATFORM_LABEL_KEY = {
  web: 'platformWeb',
  ios: 'platformIos',
  android: 'platformAndroid',
  app_unknown: 'platformAppUnknown',
  untracked: 'platformUntracked',
} as const satisfies Record<ChallengeAttemptPlatform, string>;

const PERIOD_LABEL_KEY = {
  all: 'periodAll',
  '30d': 'period30d',
  '7d': 'period7d',
} as const satisfies Record<PlatformStatsPeriod, string>;

function periodHref(period: PlatformStatsPeriod): string {
  return period === DEFAULT_PLATFORM_STATS_PERIOD
    ? '/admin/challenge-results/stats'
    : `/admin/challenge-results/stats?period=${period}`;
}

const DASH = <span className="text-muted-foreground">-</span>;

export default async function AdminChallengePlatformStatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const { period } = await searchParamsCache.parse(searchParams);
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });

  const rows = await getChallengePlatformStats(period);
  const total = rows.reduce(
    (sum, row) => ({
      started: sum.started + row.started,
      finished: sum.finished + row.finished,
      recorded: sum.recorded + row.recorded,
    }),
    { started: 0, finished: 0, recorded: 0 }
  );

  return (
    <AdminPageLayout
      breadcrumbs={[
        { label: t('challengeResults.title'), href: '/admin/challenge-results' },
        { label: t('challengePlatformStats.title') },
      ]}
      contentClassName="space-y-4"
    >
      <p className="text-sm text-muted-foreground">{t('challengePlatformStats.description')}</p>

      <nav aria-label={t('challengePlatformStats.period')} className="flex flex-wrap gap-2">
        {PLATFORM_STATS_PERIODS.map((option) => (
          <Link
            key={option}
            href={periodHref(option)}
            aria-current={option === period ? 'page' : undefined}
            className={`inline-flex items-center rounded border border-border px-3 py-1.5 text-sm transition-colors ${
              option === period
                ? 'bg-accent text-accent-foreground font-medium'
                : 'bg-card text-foreground hover:bg-accent hover:text-accent-foreground'
            }`}
          >
            {t(`challengePlatformStats.${PERIOD_LABEL_KEY[option]}`)}
          </Link>
        ))}
      </nav>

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
              {row.platform
                ? t(`challengePlatformStats.${PLATFORM_LABEL_KEY[row.platform]}`)
                : t('challengePlatformStats.total')}
            </td>
            <td className="px-4 py-3 tabular-nums">{row.started}</td>
            <td className="px-4 py-3 tabular-nums">
              {(row.platform && percentOf(row.started, total.started)) ?? DASH}
            </td>
            <td className="px-4 py-3 tabular-nums">{row.finished}</td>
            <td className="px-4 py-3 tabular-nums">
              {percentOf(row.finished, row.started) ?? DASH}
            </td>
            <td className="px-4 py-3 tabular-nums">{row.recorded}</td>
          </tr>
        )}
      />

      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>{t('challengePlatformStats.notes.finished')}</li>
        <li>{t('challengePlatformStats.notes.unfinished')}</li>
        <li>{t('challengePlatformStats.notes.appUnknown')}</li>
        <li>{t('challengePlatformStats.notes.untracked')}</li>
      </ul>
    </AdminPageLayout>
  );
}
