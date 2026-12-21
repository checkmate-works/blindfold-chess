/**
 * Delete Account (退会, `/mypage/delete-account`)
 *
 * @description
 * Explains the consequences of deleting the account and offers the confirmation button that performs it.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { listOwnMemberArticles } from '@/lib/articles/member-article-queries';
import { getAuthenticatedUser } from '@/lib/auth';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { DeleteAccountButton } from './_components';

type Props = LocalePageProps;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'metadata.deleteAccount',
    path: 'mypage/delete-account',
    noIndex: true,
  });
}

export default async function DeleteAccountPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'deleteAccount' });
  // What happens to articles is explained, and the choice to delete them
  // offered, only to a member who has written one. Writing articles is open
  // to a few members, so for everyone else the line and the checkbox would
  // describe content they do not have.
  const user = await getAuthenticatedUser();
  const hasArticles = (await listOwnMemberArticles(user.id)).length > 0;

  return (
    <PageLayout
      title={t('title')}
      locale={locale}
      breadcrumb={[
        { label: t('breadcrumbMypage'), href: '/mypage' },
        { label: t('breadcrumbAccount'), href: '/mypage/account' },
        { label: t('title') },
      ]}
    >
      <div className="space-y-6">
        <SectionTitle>{t('sectionTitle')}</SectionTitle>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t('warning')}</p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>{t('consequences.personalData')}</li>
            <li>{t('consequences.usernameLocked')}</li>
            {hasArticles && <li>{t('consequences.articles')}</li>}
            <li>{t('consequences.canReregister')}</li>
          </ul>
        </div>
        <DeleteAccountButton locale={locale} hasArticles={hasArticles} />
      </div>
    </PageLayout>
  );
}
