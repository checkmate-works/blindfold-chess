import { type ReactNode, Suspense } from 'react';

import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { ALL_REGIONS, activeMembersHref } from '../_lib/active-region';
import { daysAgo, today } from '../_lib/date-utils';
import { type BucketCount, formatShare } from '../_lib/kpi-math';
import {
  LIKE_TARGET_PAGES,
  UGC_SOURCE_PAGES,
  buildKpiNames,
  signupProgressHref,
} from '../_lib/kpi-names';
import { getDashboardSummary, sumAttempts } from '../_lib/queries';
import { UserStatsCharts } from '../users/_components/UserStatsCharts';
import { buildProviderNames } from '../users/_lib/provider-filter';
import { buildPlatformNames } from '../users/_lib/signup-platform-label';
import type { StatsChartId } from '../users/_lib/stats-charts';
import { ChallengePlatformTable } from './ChallengePlatformTable';
import { RankedCountList } from './RankedCountList';

type Row = Parameters<typeof RankedCountList>[0]['rows'][number];

/** A kind without a name yet shows its identifier rather than nothing. */
function toRows<K extends string>(
  counts: readonly BucketCount<K>[],
  names: Partial<Record<K, string>>,
  hrefOf: (bucket: K) => string | undefined = () => undefined
): Row[] {
  return counts.map(({ bucket, count }) => ({
    key: bucket,
    label: names[bucket] ?? bucket,
    count,
    href: hrefOf(bucket),
  }));
}

function largestFirst(rows: readonly Row[]): Row[] {
  return [...rows].sort((a, b) => b.count - a.count);
}

/**
 * The dashboard's summary view: the totals up to now, each with what it is
 * made of. One panel per category of the period view, in the same order, with
 * UGC posts, likes and challenges under active members as they are there.
 * Under users are also the members by country and `chart`, one more
 * distribution of them, which the period view has no counterpart of: the
 * country on a profile, rank, level and streak are known as they are now, not as they were on a day.
 */
export async function DashboardSummary({ chart }: { chart: StatsChartId }) {
  // "Active" needs a range to mean anything. These are the days the period
  // view opens on, so the two views agree.
  const recent = { startDate: daysAgo(28), endDate: today() };
  const [t, { activeMembers, users, supporters, consent }] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'Admin' }),
    getDashboardSummary(recent),
  ]);
  const { ugcPosts, likes, challenges } = activeMembers;
  const names = buildKpiNames(t);

  const agreed = consent.byDecision.find(({ bucket }) => bucket === 'granted')?.count ?? 0;
  const answers = consent.byDecision.reduce((total, { count }) => total + count, 0);
  const { opt_in: asked, opt_out: told } = consent.reach;
  // An answer can arrive without a counted view (a page loaded before views
  // were counted, or a change through "Cookie settings"), so each share is
  // capped at the views it is a share of.
  const answered = Math.min(asked.granted + asked.denied, asked.views);
  const turnedOff = Math.min(told.denied, told.views);
  const measured = Math.min(asked.granted, asked.views) + (told.views - turnedOff);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Category id="active-members" title={t('dashboardKpi.activeMembers')} isWide>
        <Figure
          value={activeMembers.recentlyActive.toLocaleString('en')}
          caption={t('dashboardKpi.summaryView.recentlyActive')}
          href={activeMembersHref({ period: recent, region: ALL_REGIONS })}
        />
        <div className="mt-6 grid grid-cols-1 gap-6 border-t border-border pt-5 lg:grid-cols-3">
          <div className="min-w-0">
            <h3 className="mb-2 text-sm font-semibold">{t('dashboardKpi.ugcPosts')}</h3>
            <Figure
              value={ugcPosts.total.toLocaleString('en')}
              caption={t('dashboardKpi.summaryView.posters', { count: ugcPosts.posters })}
            />
            <Breakdown
              title={t('dashboardKpi.summaryView.bySource')}
              rows={largestFirst(
                toRows(ugcPosts.bySource, names.ugcSource, (source) => UGC_SOURCE_PAGES[source])
              )}
            />
          </div>
          <div className="min-w-0 lg:col-span-2">
            <h3 className="mb-2 text-sm font-semibold">{t('dashboardKpi.likes')}</h3>
            <Figure value={likes.total.toLocaleString('en')} />
            <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2">
              <Breakdown
                title={t('dashboardKpi.summaryView.byLiker')}
                rows={toRows(likes.byLiker, names.liker)}
              />
              {likes.byTarget.length > 0 && (
                <Breakdown
                  title={t('dashboardKpi.summaryView.byTarget')}
                  rows={largestFirst(
                    toRows(likes.byTarget, names.likeTarget, (target) => LIKE_TARGET_PAGES[target])
                  )}
                />
              )}
            </div>
          </div>
          <div className="min-w-0 border-t border-border pt-5 lg:col-span-3">
            <h3 className="mb-2 text-sm font-semibold">{t('dashboardKpi.challenges')}</h3>
            <Figure
              value={sumAttempts(challenges).started.toLocaleString('en')}
              caption={t('dashboardKpi.summaryView.started')}
            />
            <div className="mt-5">
              <ChallengePlatformTable rows={challenges} />
            </div>
          </div>
        </div>
      </Category>

      <Category id="users" title={t('dashboardKpi.summaryView.users')} isWide>
        <Figure value={users.total.toLocaleString('en')} href="/admin/users" />
        <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-3">
          <Breakdown
            title={t('dashboardKpi.summaryView.byProgress')}
            rows={toRows(users.byProgress, names.progress, signupProgressHref)}
          />
          <Breakdown
            title={t('dashboardKpi.summaryView.byPlatform')}
            note={t('dashboardKpi.newUsersByPlatformNote')}
            rows={toRows(
              users.byPlatform,
              buildPlatformNames(t),
              (platform) => `/admin/users?platform=${platform}`
            )}
          />
          <Breakdown
            title={t('dashboardKpi.summaryView.byMethod')}
            rows={toRows(
              users.byMethod,
              buildProviderNames(t),
              (method) => `/admin/users?provider=${method}`
            )}
          />
        </div>
        <div className="mt-6 border-t border-border pt-5">
          {/* Its own queries walk every account again, so the totals do not wait for them. */}
          <Suspense fallback={<div className="h-[60rem]" />}>
            <UserStatsCharts chart={chart} />
          </Suspense>
        </div>
      </Category>

      <Category id="supporters" title={t('dashboardKpi.summaryView.supporters')}>
        <Figure
          value={supporters.active.toLocaleString('en')}
          caption={t('dashboardKpi.summaryView.monthlySupporters')}
          href="/admin/supporters?status=active"
        />
        <p className="mt-4 text-sm">
          {t('dashboardKpi.summaryView.everSupported', { count: supporters.ever })}
        </p>
      </Category>

      <Category id="cookie-consent" title={t('dashboardKpi.cookieConsentRate')}>
        {consent.since === null ? (
          <p className="text-sm text-muted-foreground">
            {t('dashboardKpi.summaryView.notCounted')}
          </p>
        ) : (
          <>
            <Figure
              value={formatShare(agreed, answers) ?? '—'}
              caption={t('dashboardKpi.summaryView.consentRate')}
            />
            <Breakdown
              title={t('dashboardKpi.consentByDecision')}
              note={t('dashboardKpi.summaryView.countedSince', { date: consent.since })}
              rows={toRows(consent.byDecision, names.consentDecision)}
            />
          </>
        )}
        {consent.viewsSince !== null && (
          <div className="mt-5 space-y-1">
            <p className="mb-3 text-sm font-medium text-muted-foreground">
              {t('dashboardKpi.consentReach')}
            </p>
            <Figure
              value={formatShare(measured, asked.views + told.views) ?? '—'}
              caption={t('dashboardKpi.summaryView.consentMeasured', {
                count: asked.views + told.views,
              })}
            />
            <Figure
              value={formatShare(answered, asked.views) ?? '—'}
              caption={t('dashboardKpi.summaryView.consentAnswered', { count: asked.views })}
            />
            <Figure
              value={formatShare(turnedOff, told.views) ?? '—'}
              caption={t('dashboardKpi.summaryView.consentTurnedOff', { count: told.views })}
            />
            <p className="pt-2 text-xs text-muted-foreground">
              {t('dashboardKpi.summaryView.consentReachNote', { date: consent.viewsSince })}
            </p>
          </div>
        )}
      </Category>
    </div>
  );
}

function Category({
  id,
  title,
  isWide = false,
  children,
}: {
  id: string;
  title: string;
  /** Takes the full row, for a category with several breakdowns side by side. */
  isWide?: boolean;
  children: ReactNode;
}) {
  const titleId = `summary-${id}`;
  return (
    <section
      aria-labelledby={titleId}
      className={`min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5 ${isWide ? 'xl:col-span-2' : ''}`}
    >
      <h2 id={titleId} className="mb-2 text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A total, with what it counts beside it where the heading does not say. */
function Figure({ value, caption, href }: { value: string; caption?: string; href?: string }) {
  const figure = (
    <span className="text-2xl font-semibold tabular-nums tracking-tight">{value}</span>
  );
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      {href ? (
        <Link href={href} className="underline underline-offset-4">
          {figure}
        </Link>
      ) : (
        figure
      )}
      {caption && <span className="text-sm text-muted-foreground">{caption}</span>}
    </p>
  );
}

function Breakdown({ title, note, rows }: { title: string; note?: string; rows: Row[] }) {
  return (
    <div className="mt-5 min-w-0">
      <p className="mb-3 text-sm font-medium text-muted-foreground">{title}</p>
      <RankedCountList rows={rows} />
      {note && <p className="mt-3 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
