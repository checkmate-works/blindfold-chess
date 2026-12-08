/**
 * Admin User Detail (ユーザー詳細)
 *
 * @description
 * Per-user admin view. Consolidates everything that used to crowd the user
 * list's "Actions" column — cross-links to posts / activity / subscriptions,
 * ban/unban — plus richer per-user data (role, rank history, streak and
 * reminder, subscriptions, moderation history, challenge results moderation
 * removed) that has no room in the list.
 * Reached via the "Details" link in the list's ID column.
 *
 * The streak section is read-only on purpose. It answers "why did this member
 * get (or not get) a reminder"; there is deliberately no control to change a
 * streak or a reminder's sent mark, since either would write the member's
 * record by hand.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { MaskedEmail } from '@/app/admin/_components/MaskedEmail';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { countryName } from '@/app/admin/_lib/country-name';
import { formatDate, formatDateTime } from '@/app/admin/_lib/format';
import { isDeclaredCountryUnseen } from '@blindfold-chess/features/streak';

import { getOptionalUser } from '@/lib/auth';
import { isSubscriptionActive } from '@/lib/billing/subscription-constants';
import { countryCodeToFlag, isValidCountryCode } from '@/lib/countries';
import { ALL_RANK_SLUGS, isMukyuSlug } from '@/lib/db/data/ranks';
import { createAdminClient } from '@/lib/supabase/admin';

import { AdminBadge } from '../../_components/AdminBadge';
import { AdminDataTable } from '../../_components/AdminDataTable';
import { AdminExternalLink } from '../../_components/AdminExternalLink';
import { AdminPageLayout } from '../../_components/AdminPageLayout';
import { AdminUserLink } from '../../_components/AdminUserLink';
import { BanButton } from '../_components/BanButton';
import { CopyUserIdButton } from '../_components/CopyUserIdButton';
import { StatusBadge } from '../_components/StatusBadge';
import { TimeZoneCountryFlags } from '../_components/TimeZoneCountryFlags';
import { UnbanButton } from '../_components/UnbanButton';
import { getSignupMethod } from '../_lib/queries';
import { fetchUserStreakDetail } from '../_lib/queries/streak';
import { SIGNUP_METHOD_I18N_KEY } from '../_lib/signup-method';
import { signupPlatformLabelKey } from '../_lib/signup-platform-label';
import { DetailSection } from './_components/DetailSection';
import { GrantRankButton } from './_components/GrantRankButton';
import { InfoRow } from './_components/InfoRow';
import { fetchUserDetail } from './_lib/queries';

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();

  const { id } = await params;
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const adminClient = createAdminClient();
  const [detail, streak] = await Promise.all([
    fetchUserDetail(adminClient, id),
    fetchUserStreakDetail(id),
  ]);
  if (!detail) {
    notFound();
  }

  const {
    authUser,
    profile,
    role,
    subscriptions,
    moderationEntries,
    removedChallengeResults,
    ranks,
    currentRank,
    banReason,
    signupPlatform,
  } = detail;

  const currentUser = await getOptionalUser();
  const isCurrentUser = currentUser?.id === authUser.id;

  const isDeleted = profile?.deletedAt != null;
  const isBanned = profile?.bannedAt != null;
  const isPremium = subscriptions.some((s) => isSubscriptionActive(s));
  const signupMethod = getSignupMethod(authUser);

  // Admin.stats.rankNames.<RankSlug>: Admin.stats.rankNames.mukyu, Admin.stats.rankNames.5kyu, Admin.stats.rankNames.4kyu, Admin.stats.rankNames.3kyu, Admin.stats.rankNames.2kyu, Admin.stats.rankNames.1kyu, Admin.stats.rankNames.1dan (ALL_RANK_SLUGS; callers pass achieved ranks and the non-mukyu remainder)
  const rankName = (slug: string) => t(`stats.rankNames.${slug}`);
  const achievedSlugs = new Set(ranks.map((r) => r.slug));
  const availableRanks = ALL_RANK_SLUGS.filter(
    (slug) => !isMukyuSlug(slug) && !achievedSlugs.has(slug)
  ).map((slug) => ({ slug, label: rankName(slug) }));

  return (
    <AdminPageLayout
      breadcrumbs={[
        { label: t('users'), href: '/admin/users' },
        { label: profile?.username ?? authUser.id },
      ]}
      actions={
        <>
          <StatusBadge
            profile={profile}
            banReason={banReason}
            labels={{
              anonymous: t('usersTable.anonymous'),
              deleted: t('usersTable.deleted'),
              banned: t('usersTable.banned'),
              active: t('usersTable.active'),
            }}
          />
          <span
            className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${
              isPremium
                ? 'bg-success-soft text-success-soft-foreground'
                : 'bg-secondary text-foreground'
            }`}
          >
            {isPremium ? t('usersTable.premium') : t('usersTable.free')}
          </span>
          {removedChallengeResults.length > 0 && (
            <AdminBadge variant="danger">
              {t('usersTable.detail.removedChallengeResultsBadge', {
                count: removedChallengeResults.length,
              })}
            </AdminBadge>
          )}
        </>
      }
      contentClassName="space-y-6"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <DetailSection title={t('usersTable.detail.basicInfo')}>
          <dl>
            <InfoRow label={t('usersTable.detail.accountId')}>
              <span className="inline-flex items-center gap-2">
                <code className="text-xs">{authUser.id}</code>
                <CopyUserIdButton
                  userId={authUser.id}
                  labels={{
                    copyUserId: t('usersTable.copyUserId'),
                    copyUserIdSuccess: t('usersTable.copyUserIdSuccess'),
                  }}
                />
              </span>
            </InfoRow>
            <InfoRow label={t('usersTable.email')}>
              <MaskedEmail
                email={authUser.email}
                labels={{
                  revealEmail: t('usersTable.revealEmail'),
                  hideEmail: t('usersTable.hideEmail'),
                }}
                fallback="—"
              />
            </InfoRow>
            <InfoRow label={t('usersTable.username')}>
              {profile?.username ? (
                <AdminExternalLink path={`/u/${encodeURIComponent(profile.username)}`}>
                  {profile.username}
                </AdminExternalLink>
              ) : (
                '—'
              )}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.country')}>
              {profile?.country
                ? isValidCountryCode(profile.country)
                  ? `${countryCodeToFlag(profile.country)} ${countryName(profile.country)}`
                  : profile.country
                : '—'}
              {isDeclaredCountryUnseen(profile?.country, streak.countries) && (
                <span className="ml-2">
                  <AdminBadge variant="warning">
                    {t('usersTable.detail.declaredCountryUnseen')}
                  </AdminBadge>
                </span>
              )}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.tzCountry')}>
              {!streak.countries ? (
                '—'
              ) : streak.countries.primary || streak.countries.latest ? (
                <TimeZoneCountryFlags
                  summary={streak.countries}
                  nowLabel={(country) => t('usersTable.detail.tzCountryNow', { country })}
                  withNames
                />
              ) : (
                t('usersTable.detail.tzCountryNone')
              )}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.role')}>
              {role ?? t('usersTable.defaultRole')}
            </InfoRow>
            <InfoRow label={t('usersTable.signupMethod')}>
              {/* Admin.usersTable.<SIGNUP_METHOD_I18N_KEY[SignupMethod]>: Admin.usersTable.providerGoogle, Admin.usersTable.providerApple, Admin.usersTable.providerEmail, Admin.usersTable.providerUnknown (SIGNUP_METHOD_ORDER) */}
              {t(`usersTable.${SIGNUP_METHOD_I18N_KEY[signupMethod]}`)}
            </InfoRow>
            <InfoRow label={t('usersTable.signupPlatform')}>
              {/* Admin.usersTable.<signupPlatformLabelKey>: Admin.usersTable.platformWeb, Admin.usersTable.platformIos, Admin.usersTable.platformAndroid, Admin.usersTable.platformNotRecorded */}
              {t(`usersTable.${signupPlatformLabelKey(signupPlatform)}`)}
            </InfoRow>
            <InfoRow label={t('usersTable.createdAt')}>{formatDate(authUser.created_at)}</InfoRow>
          </dl>
        </DetailSection>

        <DetailSection title={t('usersTable.detail.rankSection')}>
          <dl>
            <InfoRow label={t('usersTable.detail.currentRank')}>
              {currentRank ? rankName(currentRank.slug) : t('usersTable.detail.noRank')}
            </InfoRow>
          </dl>
          {ranks.length > 0 && (
            <ul className="mt-3 space-y-1">
              {ranks.map((rank) => (
                <li
                  key={rank.slug}
                  className="flex items-center justify-between text-sm text-muted-foreground"
                >
                  <span className="text-foreground">{rankName(rank.slug)}</span>
                  <span>{formatDate(rank.achievedAt)}</span>
                </li>
              ))}
            </ul>
          )}
          {!isDeleted && profile && (
            <div className="mt-3">
              <GrantRankButton userId={authUser.id} availableRanks={availableRanks} />
            </div>
          )}
        </DetailSection>

        <DetailSection title={t('usersTable.detail.streakSection')}>
          <dl>
            <InfoRow label={t('usersTable.detail.currentStreak')}>
              {streak.snapshot?.current ?? 0}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.longestStreak')}>
              {streak.snapshot?.longest ?? 0}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.lastPracticeDate')}>
              {streak.snapshot
                ? t('usersTable.detail.lastPracticeDateValue', {
                    date: streak.snapshot.lastPracticeDate,
                    days: streak.snapshot.practiceDays,
                  })
                : t('usersTable.detail.neverPractised')}
            </InfoRow>
            {streak.snapshot && (
              <InfoRow label={t('usersTable.detail.streakToday')}>
                {streak.snapshot.today} ({streak.snapshot.timeZone})
              </InfoRow>
            )}
            <InfoRow label={t('usersTable.detail.streakDisplay')}>
              {(streak.preferences?.displayEnabled ?? true)
                ? t('usersTable.detail.shown')
                : t('usersTable.detail.hidden')}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.reminder')}>
              {streak.preferences?.reminderEnabled
                ? `${streak.preferences.reminderTime} (${streak.preferences.timeZone})`
                : t('usersTable.detail.off')}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.lastRemindedOn')}>
              {streak.preferences?.lastRemindedOn ?? '—'}
            </InfoRow>
            <InfoRow label={t('usersTable.detail.pushDevices')}>{streak.pushDeviceCount}</InfoRow>
          </dl>
          {streak.countries && streak.countries.countries.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-medium">
                {t('usersTable.detail.practiceLocations')}
              </h3>
              <ul className="mt-2 space-y-1">
                {streak.countries.countries.map((c) => (
                  <li key={c.country} className="flex justify-between gap-4 text-sm">
                    <span title={c.timeZones.join(', ')}>
                      {countryCodeToFlag(c.country)} {countryName(c.country)}
                      <span className="ml-2 text-xs text-muted-foreground">
                        {c.timeZones.join(', ')}
                      </span>
                    </span>
                    <span className="whitespace-nowrap text-muted-foreground">
                      {t('usersTable.detail.practiceLocationDays', {
                        days: c.days,
                        from: c.firstDate,
                        to: c.lastDate,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </DetailSection>

        <DetailSection title={t('usersTable.detail.subscriptionsSection')}>
          <AdminDataTable
            headers={[
              t('usersTable.detail.subStatus'),
              t('usersTable.detail.subPriceId'),
              t('usersTable.detail.subPeriod'),
              t('usersTable.detail.subCancelAt'),
            ]}
            items={subscriptions}
            emptyMessage={t('usersTable.detail.noSubscriptions')}
            renderRow={(sub) => (
              <tr key={sub.id} className="border-t border-border">
                <td className="px-4 py-3">{sub.status}</td>
                <td className="px-4 py-3">
                  <code className="text-xs">{sub.stripePriceId}</code>
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {formatDate(sub.currentPeriodStart)} – {formatDate(sub.currentPeriodEnd)}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{formatDate(sub.cancelAt)}</td>
              </tr>
            )}
          />
        </DetailSection>

        <DetailSection title={t('usersTable.detail.moderationSection')}>
          <AdminDataTable
            headers={[
              t('usersTable.detail.modAction'),
              t('usersTable.detail.modReason'),
              t('usersTable.detail.modActor'),
              t('usersTable.detail.modDate'),
            ]}
            items={moderationEntries}
            emptyMessage={t('usersTable.detail.noModerationActions')}
            renderRow={(entry) => (
              <tr key={entry.id} className="border-t border-border align-top">
                <td className="px-4 py-3 font-medium">{entry.action}</td>
                <td className="px-4 py-3 text-muted-foreground">{entry.reason ?? '—'}</td>
                <td className="px-4 py-3">
                  <AdminUserLink
                    userId={entry.actorId}
                    username={entry.actorUsername}
                    deletedLabel={t('deletedUser')}
                    provisionalLabel={t('provisionalUser')}
                  />
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {formatDateTime(entry.createdAt)}
                </td>
              </tr>
            )}
          />
        </DetailSection>
      </div>

      <DetailSection title={t('usersTable.detail.removedChallengeResultsSection')}>
        <AdminDataTable
          headers={[
            t('challengeResults.columns.menu'),
            t('challengeResults.columns.score'),
            t('challengeResults.columns.mistakes'),
            t('challengeResults.columns.time'),
            t('challengeResults.columns.recordedAt'),
            t('usersTable.detail.removedAt'),
            t('usersTable.detail.modReason'),
            t('usersTable.detail.modActor'),
          ]}
          items={removedChallengeResults}
          emptyMessage={t('usersTable.detail.noRemovedChallengeResults')}
          renderRow={(result) => (
            <tr key={result.id} className="border-t border-border align-top">
              <td className="px-4 py-3">
                <div>{result.menuType}</div>
                <div className="text-xs text-muted-foreground">{result.leaderboardKey}</div>
              </td>
              <td className="px-4 py-3">{result.score}</td>
              <td className="px-4 py-3">{result.incorrectAnswers}</td>
              <td className="px-4 py-3">{result.timeTaken}</td>
              <td className="px-4 py-3 text-muted-foreground">
                {formatDateTime(result.recordedAt)}
              </td>
              <td className="px-4 py-3 text-muted-foreground">
                {formatDateTime(result.removedAt)}
              </td>
              <td className="px-4 py-3 text-muted-foreground">{result.reason ?? '—'}</td>
              <td className="px-4 py-3">
                {result.actorId ? (
                  <AdminUserLink
                    userId={result.actorId}
                    username={result.actorUsername}
                    deletedLabel={t('deletedUser')}
                    provisionalLabel={t('provisionalUser')}
                  />
                ) : (
                  '—'
                )}
              </td>
            </tr>
          )}
        />
        {removedChallengeResults.length > 0 && (
          <div className="mt-3">
            <Link
              href={`/admin/challenge-results?user=${authUser.id}&status=removed`}
              className="rounded border border-border bg-card px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
            >
              {t('usersTable.detail.viewRemovedChallengeResults')}
            </Link>
          </div>
        )}
      </DetailSection>

      <DetailSection title={t('usersTable.detail.adminActions')}>
        <div className="flex flex-wrap items-center gap-2">
          {profile && (
            <>
              <Link
                href={`/admin/topic_posts?user=${encodeURIComponent(profile.username)}`}
                className="rounded border border-border bg-card px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
              >
                {t('usersTable.viewPosts')}
              </Link>
              <Link
                href={`/admin/activity-log?user=${encodeURIComponent(profile.username)}`}
                className="rounded border border-border bg-card px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
              >
                {t('usersTable.viewActivity')}
              </Link>
              <Link
                href={`/admin/subscriptions?user=${authUser.id}`}
                className="rounded border border-border bg-card px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
              >
                {t('usersTable.viewSubscriptions')}
              </Link>
            </>
          )}
          {!isCurrentUser && !isDeleted && profile && (
            <>
              {isBanned ? <UnbanButton userId={authUser.id} /> : <BanButton userId={authUser.id} />}
            </>
          )}
        </div>
      </DetailSection>
    </AdminPageLayout>
  );
}
