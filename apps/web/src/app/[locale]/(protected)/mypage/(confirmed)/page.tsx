/**
 * My Page (マイページ, `/mypage`)
 *
 * @description
 * The authenticated user's personal hub. Shows profile card and dashboard
 * sections (Challenge: belt system & records, Social: posts & likes).
 * Distinct from the root dashboard (`/`) which provides quick-access shortcuts.
 *
 * @flow
 * - Profile card with avatar, display name, edit/view links
 * - Activity card: the Exp heatmap, with the streak (連続練習日数) on its title line
 * - Challenge section: Belt System, My Records
 * - Social section: Posts, Likes, and Articles for members allowed to write
 *   them (`canWriteMemberArticles`; the article pages are not found for
 *   anyone else, so the entry is not shown to them either)
 * - Practice section: own Position Memory problems, Puzzles, and unpublished drafts
 * - Account section: Account settings (email, login methods), Monthly support
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ChallengeCard } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { getLevelProgress } from '@blindfold-chess/features/exp';
import { PracticeIcon } from '@blindfold-chess/icons';
import {
  FaCalendarAlt,
  FaChartLine,
  FaCog,
  FaComments,
  FaCreditCard,
  FaDumbbell,
  FaHeart,
  FaLock,
  FaNewspaper,
  FaPen,
  FaRegEdit,
  FaRegFileAlt,
  FaTrophy,
  FaUser,
} from 'react-icons/fa';

import { canWriteMemberArticles } from '@/lib/articles/access';
import { getAuthenticatedUser } from '@/lib/auth';
import { resolveAuthorName } from '@/lib/users/display-name';

import {
  DashboardCard,
  DashboardSection,
  DashboardSectionHeader,
  Divider,
  PageLayout,
  UserAvatar,
} from '@/app/[locale]/_components';
import { TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { ExpActivityHeatmap } from './_components/ExpActivityHeatmap';
import { StreakSummaryLine } from './_components/StreakSummaryLine';
import { getExpHeatmapData } from './_lib/getExpHeatmapData';
import { getMypageDashboardData } from './_lib/getMypageDashboardData';

type Props = LocalePageProps;

/** Sized like the `text-lg` heading glyphs they replace. */
const SECTION_ICON_CLASSES = 'h-[18px] w-[18px] text-primary';

/** Fills the shortcut card's icon box the way its `text-2xl` glyphs did. */
const CARD_ICON_CLASSES = 'h-6 w-6 text-primary';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'metadata.mypage',
    path: 'mypage',
    noIndex: true,
  });
}

export default async function MypagePage({ params }: Props) {
  const { locale } = await params;
  const [t, tArticles] = await Promise.all([
    getTranslations({ locale, namespace: 'Mypage' }),
    getTranslations({ locale, namespace: 'memberArticles' }),
  ]);

  const user = await getAuthenticatedUser();
  const canWriteArticles = canWriteMemberArticles(user.id);
  const [data, expHeatmapData] = await Promise.all([
    getMypageDashboardData(user.id),
    getExpHeatmapData(user.id),
  ]);

  const levelProgress = getLevelProgress(data.totalExp);
  const expInCurrentLevel = data.totalExp - levelProgress.currentLevelExp;
  const expNeededForNext = levelProgress.nextLevelExp - levelProgress.currentLevelExp;
  const expRemaining = expNeededForNext - expInCurrentLevel;
  const progressPercent = Math.round(levelProgress.progress * 100);

  return (
    <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
      {/* User profile card */}
      <div className="flex items-center gap-4">
        <UserAvatar
          profileHref={null}
          avatarUrl={data.avatarUrl}
          displayName={resolveAuthorName(data, { fallback: '' })}
          locale={locale}
          size="lg"
          showName={false}
        />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-foreground truncate">
            {resolveAuthorName(data, { fallback: t('title') })}
          </h2>
          {data.username && <p className="text-sm text-muted-foreground">@{data.username}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {data.username && (
              <Link
                href={`/u/${data.username}`}
                locale={locale}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                <FaUser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('dashboard.viewProfile')}</span>
              </Link>
            )}
            <Link
              href="/mypage/profile"
              locale={locale}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <FaPen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('dashboard.editProfile')}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Level progress */}
      <div className="mt-4">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-sm font-semibold text-foreground">
            {t('dashboard.levelLabel', { level: levelProgress.level })}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('dashboard.expProgress', {
              current: expInCurrentLevel.toLocaleString(),
              next: expNeededForNext.toLocaleString(),
            })}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {t('dashboard.expRemaining', {
            remaining: expRemaining.toLocaleString(),
          })}
        </p>
        <p className="mt-2 text-center">
          <Link
            href="/leaderboard/exp/all-time"
            locale={locale}
            className={`text-xs ${TEXT_LINK_MUTED_CLASSES}`}
          >
            {t('dashboard.viewExpLeaderboard')}
          </Link>
        </p>
      </div>

      <Divider />

      {/* Exp activity heatmap */}
      <section className="rounded-lg border border-border bg-card p-4">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="text-sm font-semibold text-foreground">
            <FaCalendarAlt
              className="mr-1.5 inline-block h-3.5 w-3.5 align-[-0.125em] text-muted-foreground"
              aria-hidden="true"
            />
            {t('dashboard.activityTitle')}
          </h3>
          <StreakSummaryLine />
        </div>
        <ExpActivityHeatmap
          data={expHeatmapData}
          legendLess={t('dashboard.heatmapLess')}
          legendMore={t('dashboard.heatmapMore')}
        />
      </section>

      {/* Dashboard sections — same structure as home page VsAiCard */}
      <DashboardCard>
        {/* Challenge section */}
        <DashboardSection>
          <DashboardSectionHeader
            icon={<FaTrophy className={SECTION_ICON_CLASSES} aria-hidden="true" />}
            title={t('dashboard.challengeTitle')}
          />
          <div className="flex flex-wrap gap-3 mt-3">
            <ChallengeCard
              locale={locale}
              href="/mypage/challenges"
              label={t('dashboard.myRecords')}
              icon={<FaChartLine className={CARD_ICON_CLASSES} aria-hidden="true" />}
            />
          </div>
        </DashboardSection>

        {/* Social section */}
        <DashboardSection>
          <DashboardSectionHeader
            icon={<FaComments className={SECTION_ICON_CLASSES} aria-hidden="true" />}
            title={t('dashboard.socialTitle')}
          />
          <div className="flex flex-wrap gap-3 mt-3">
            <ChallengeCard
              locale={locale}
              href="/mypage/posts"
              label={t('dashboard.postsTitle')}
              icon={<FaRegFileAlt className={CARD_ICON_CLASSES} aria-hidden="true" />}
            />
            <ChallengeCard
              locale={locale}
              href="/mypage/likes"
              label={t('dashboard.likesTitle')}
              icon={<FaHeart className={CARD_ICON_CLASSES} aria-hidden="true" />}
            />
            {canWriteArticles && (
              <ChallengeCard
                locale={locale}
                href="/mypage/articles"
                label={tArticles('menuLabel')}
                icon={<FaNewspaper className={CARD_ICON_CLASSES} aria-hidden="true" />}
              />
            )}
          </div>
        </DashboardSection>

        {/* Practice section */}
        <DashboardSection>
          <DashboardSectionHeader
            icon={<FaDumbbell className={SECTION_ICON_CLASSES} aria-hidden="true" />}
            title={t('dashboard.practiceTitle')}
          />
          <div className="flex flex-wrap gap-3 mt-3">
            <ChallengeCard
              locale={locale}
              href="/mypage/problems/memory"
              label={t('dashboard.myPositionMemory')}
              icon={
                <PracticeIcon
                  name="position_memory"
                  size={24}
                  className="text-primary"
                  aria-hidden="true"
                />
              }
            />
            <ChallengeCard
              locale={locale}
              href="/mypage/problems/puzzles"
              label={t('dashboard.myPuzzles')}
              icon={
                <PracticeIcon name="puzzle" size={24} className="text-primary" aria-hidden="true" />
              }
            />
            <ChallengeCard
              locale={locale}
              href="/mypage/drafts"
              label={t('dashboard.myDrafts')}
              icon={<FaRegEdit className={CARD_ICON_CLASSES} aria-hidden="true" />}
            />
          </div>
        </DashboardSection>

        {/* Account section */}
        <DashboardSection>
          <DashboardSectionHeader
            icon={<FaCog className={SECTION_ICON_CLASSES} aria-hidden="true" />}
            title={t('dashboard.accountTitle')}
          />
          <div className="flex flex-wrap gap-3 mt-3">
            <ChallengeCard
              locale={locale}
              href="/mypage/account"
              label={t('dashboard.accountSettingsTitle')}
              icon={<FaLock className={CARD_ICON_CLASSES} aria-hidden="true" />}
            />
            <ChallengeCard
              locale={locale}
              href="/mypage/subscription"
              label={t('dashboard.subscriptionTitle')}
              icon={<FaCreditCard className={CARD_ICON_CLASSES} aria-hidden="true" />}
            />
          </div>
        </DashboardSection>
      </DashboardCard>
    </PageLayout>
  );
}
