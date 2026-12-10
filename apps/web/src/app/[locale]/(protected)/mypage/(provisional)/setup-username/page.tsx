/**
 * Username Setup (アカウント登録 — ユーザー名の設定, `/mypage/setup-username`)
 *
 * @description
 * Final sign-up step for a provisional account: the form that chooses the username and display name.
 */
import { getTranslations } from 'next-intl/server';

import { PageLayout, SectionTitle, SignUpPageTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

import { UsernameForm } from './_components';

export function generateMetadata({ params }: Props) {
  return createPageMetadata({
    params,
    namespace: 'metadata.setupUsername',
    path: 'mypage/setup-username',
    noIndex: true,
  });
}

export default async function SetupUsernamePage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'setupUsername' });
  const tSignUp = await getTranslations({ locale, namespace: 'signUp' });

  return (
    <PageLayout
      title={<SignUpPageTitle title={tSignUp('title')} badge={tSignUp('freeBadge')} />}
      locale={locale}
    >
      <SectionTitle>{t('sectionTitle')}</SectionTitle>
      <UsernameForm locale={locale} />
    </PageLayout>
  );
}
