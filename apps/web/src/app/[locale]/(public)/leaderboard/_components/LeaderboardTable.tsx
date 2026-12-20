'use client';

import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { SubsectionTitle } from '@/app/[locale]/_components/SubsectionTitle';

import type { LeaderboardRow } from '../_lib/types';
import { LeaderboardTableHeader } from './LeaderboardTableHeader';
import { LeaderboardTableRow } from './LeaderboardTableRow';
import { LeaderboardEmptyState, LeaderboardTableShell } from './LeaderboardTableShell';

type Props = {
  rows: LeaderboardRow[];
  currentUserId: string | null;
  /** The viewer's row when they rank on another page; `null` otherwise. */
  currentUserRank: LeaderboardRow | null;
  locale: string;
  /** Viewer opted out of leaderboards — explains their missing own-rank row. */
  viewerHidden?: boolean;
};

/** A line linking to the privacy tab of the preferences page. */
function PrivacySettingsLink({ label, locale }: { label: string; locale: string }) {
  return (
    <p className="text-xs text-muted-foreground">
      <Link
        href="/preferences?tab=privacy"
        locale={locale}
        className="underline underline-offset-2 hover:text-foreground"
      >
        {label}
      </Link>
    </p>
  );
}

/**
 * A score leaderboard page, laid out as the mobile app's board: the
 * viewer's own row first under "Your rank", wherever they stand, then the
 * ranking itself, where their row is tinted too when it falls on this page.
 *
 * @description
 * Under the own row, a link to the privacy setting that takes the viewer
 * off leaderboards: seeing their own name is the only moment a viewer who
 * would rather not be listed learns that opting out is possible, as the
 * setting is otherwise buried in preferences. A viewer who has opted out
 * gets the note that says why they have no row in its place. A viewer with
 * no row (not ranked, or signed out) sees the ranking alone.
 */
export function LeaderboardTable({
  rows,
  currentUserId,
  currentUserRank,
  locale,
  viewerHidden = false,
}: Props) {
  const t = useTranslations('leaderboard');

  if (rows.length === 0) {
    return <LeaderboardEmptyState message={t('emptyState')} />;
  }

  const viewerRow =
    (currentUserId !== null && rows.find((r) => r.userId === currentUserId)) || currentUserRank;

  return (
    <div className="space-y-8">
      {viewerHidden ? (
        <section className="space-y-3">
          <SubsectionTitle>{t('yourRow')}</SubsectionTitle>
          <PrivacySettingsLink label={t('hiddenNotice')} locale={locale} />
        </section>
      ) : viewerRow ? (
        <section className="space-y-3">
          <SubsectionTitle>{t('yourRow')}</SubsectionTitle>
          <LeaderboardTableShell ariaLabel={t('yourRow')}>
            <tbody>
              <LeaderboardTableRow row={viewerRow} isCurrentUser locale={locale} />
            </tbody>
          </LeaderboardTableShell>
          <PrivacySettingsLink label={t('optOutLink')} locale={locale} />
        </section>
      ) : null}

      <LeaderboardTableShell ariaLabel={t('title')}>
        <LeaderboardTableHeader />
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <LeaderboardTableRow
              key={row.userId}
              row={row}
              isCurrentUser={row.userId === currentUserId}
              locale={locale}
            />
          ))}
        </tbody>
      </LeaderboardTableShell>
    </div>
  );
}
