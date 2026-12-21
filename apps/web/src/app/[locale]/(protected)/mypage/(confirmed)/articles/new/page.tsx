/**
 * New Article (記事を書く, `/mypage/articles/new`)
 *
 * @description
 * Starts a member article. Nothing is stored until the first save, which
 * creates the draft in the page's locale and moves to its edit page; images
 * can be added from there on. Only members on the writer allow-list
 * (`canWriteMemberArticles`) reach the page.
 *
 * @flow
 * 1. Write a title and body
 * 2. "Save draft" creates the draft → `/mypage/articles/{id}/edit`
 * 3. "Publish" creates the draft, publishes it → `/mypage/articles/{id}/edit`
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { canWriteMemberArticles } from '@/lib/articles/access';
import { getAuthenticatedUser } from '@/lib/auth';

import { PageLayout } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { MemberArticleForm } from '../_components/MemberArticleForm';

export async function generateMetadata({ params }: LocalePageProps): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'memberArticles',
    titleKey: 'newArticle',
    path: 'mypage/articles/new',
    omitDescription: true,
    noIndex: true,
  });
}

export default async function NewMemberArticlePage({ params }: LocalePageProps) {
  const { locale } = await params;
  const user = await getAuthenticatedUser();
  if (!canWriteMemberArticles(user.id)) notFound();

  const t = await getTranslations({ locale, namespace: 'memberArticles' });

  return (
    <PageLayout
      title={t('newArticle')}
      locale={locale}
      breadcrumb={[
        { label: t('breadcrumbMypage'), href: '/mypage' },
        { label: t('pageTitle'), href: '/mypage/articles' },
        { label: t('newArticle') },
      ]}
    >
      <MemberArticleForm locale={locale} />
    </PageLayout>
  );
}
