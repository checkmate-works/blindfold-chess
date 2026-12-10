/**
 * Profile Edit (プロフィール編集, `/mypage/profile`)
 *
 * @description
 * Form for editing the signed-in user's public profile (display name, bio, chess accounts), linked to the public profile and the account page.
 *
 * Within `JOIN_ANNOUNCEMENT_REASK_DAYS` of joining, a member who never answered
 * the onboarding's arrival-announcement question (参加告知) is asked it again
 * after their first saved change here (`JoinAnnouncementPrompt`).
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { Link } from '@/i18n/routing';

import { getAuthenticatedUser } from '@/lib/auth';
import { isWithinJoinAnnouncementReaskWindow } from '@/lib/feed-items/member-joined';
import { hasJoinAnnouncementDecision } from '@/lib/feed-items/member-joined-mutations';
import { getViewerProfile } from '@/lib/users/viewer-profile';

import { Divider, PageLayout } from '@/app/[locale]/_components';
import { TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { ProfileForm } from './_components';

type Props = LocalePageProps;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'metadata.profile',
    path: 'mypage/profile',
    noIndex: true,
  });
}

export default async function ProfilePage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'profile' });

  const user = await getAuthenticatedUser();

  const profile = await getViewerProfile(user.id);

  if (!profile) {
    notFound();
  }

  // Checked only inside the window, so long-standing members cost no query.
  // They hold a `not_offered` row anyway; the window is what keeps a late
  // "signed up" card from being offered.
  const askJoinAnnouncement =
    isWithinJoinAnnouncementReaskWindow(profile.createdAt, new Date()) &&
    !(await hasJoinAnnouncementDecision(user.id));

  return (
    <PageLayout
      title={t('title')}
      locale={locale}
      breadcrumb={[{ label: t('breadcrumbMypage'), href: '/mypage' }, { label: t('title') }]}
    >
      <div className="mb-4">
        <Link
          href={`/u/${profile.username}`}
          locale={locale}
          className="rounded-full border border-border px-4 py-1.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
        >
          {t('viewPublicProfile', { username: profile.username })}
        </Link>
      </div>

      <ProfileForm locale={locale} profile={profile} askJoinAnnouncement={askJoinAnnouncement} />

      <Divider />

      {/* Email, password, login methods and account deletion live on the
          account page: this form is where a new member lands right after
          sign-up, and "Delete account" is the wrong thing to show there. */}
      <Link
        href="/mypage/account"
        locale={locale}
        className={`inline-block text-sm ${TEXT_LINK_MUTED_CLASSES}`}
      >
        {t('accountLink')}
      </Link>
    </PageLayout>
  );
}
