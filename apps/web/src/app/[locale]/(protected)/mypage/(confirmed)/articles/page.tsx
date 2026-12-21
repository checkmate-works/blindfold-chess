/**
 * My Articles (自分の記事, `/mypage/articles`)
 *
 * @description
 * Every article the member has written, in any status, most recently updated
 * first. Each row shows its status (draft, published, removed by the
 * moderators) and the actions that status allows. Only members on the writer
 * allow-list (`canWriteMemberArticles`) reach the page; for everyone else it
 * does not exist, the same as the menu entry that leads here.
 *
 * @flow
 * 1. "Write an article" opens `/mypage/articles/new`
 * 2. "Edit" opens `/mypage/articles/{id}/edit` (not offered once removed)
 * 3. "View" opens the public page (published only)
 * 4. "Delete" asks for confirmation, deletes, and refreshes the list
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';

import { canWriteMemberArticles } from '@/lib/articles/access';
import { listOwnMemberArticles } from '@/lib/articles/member-article-queries';
import { getAuthenticatedUser } from '@/lib/auth';

import { PageLayout } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { MemberArticleList, type MemberArticleListItem } from './_components/MemberArticleList';
import { memberArticlePublicPath } from './_lib/paths';
import { toMemberArticleStatus } from './_lib/status';

export async function generateMetadata({ params }: LocalePageProps): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'memberArticles',
    titleKey: 'pageTitle',
    path: 'mypage/articles',
    omitDescription: true,
    noIndex: true,
  });
}

export default async function MyArticlesPage({ params }: LocalePageProps) {
  const { locale } = await params;
  const user = await getAuthenticatedUser();
  if (!canWriteMemberArticles(user.id)) notFound();

  const [t, summaries] = await Promise.all([
    getTranslations({ locale, namespace: 'memberArticles' }),
    listOwnMemberArticles(user.id),
  ]);

  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const articles: MemberArticleListItem[] = summaries.map((summary) => {
    const status = toMemberArticleStatus(summary.status);
    return {
      id: summary.id,
      title: summary.title,
      status,
      updatedAt: summary.updatedAt.toISOString(),
      updatedAtLabel: dateFormat.format(summary.updatedAt),
      viewHref:
        status === 'published' ? memberArticlePublicPath(summary.locale, summary.slug) : null,
    };
  });

  return (
    <PageLayout
      title={t('pageTitle')}
      locale={locale}
      breadcrumb={[{ label: t('breadcrumbMypage'), href: '/mypage' }, { label: t('pageTitle') }]}
    >
      <div className="space-y-4">
        <div className="flex justify-end">
          <Link href="/mypage/articles/new" locale={locale}>
            <Button asChild variant="primary" size="sm">
              {t('newArticle')}
            </Button>
          </Link>
        </div>
        <MemberArticleList articles={articles} locale={locale} />
      </div>
    </PageLayout>
  );
}
