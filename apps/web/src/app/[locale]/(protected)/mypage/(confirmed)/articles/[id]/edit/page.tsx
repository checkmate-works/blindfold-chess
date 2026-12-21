/**
 * Edit Article (記事を編集, `/mypage/articles/{id}/edit`)
 *
 * @description
 * Edits one of the member's own articles: save, publish, or take it back to a
 * draft. Someone else's article, an editorial one and an unknown ID are all
 * not found. An article the moderators removed stays the member's (it is
 * listed and can be deleted) but can no longer be edited, so the page says
 * so instead of opening the editor. Only members on the writer allow-list
 * (`canWriteMemberArticles`) reach the page.
 *
 * @flow
 * 1. Load the article (`getOwnMemberArticle`) → not found unless it is the member's
 * 2. Removed → a notice only
 * 3. Otherwise the editor, with "Publish" or "Unpublish" by status
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { canWriteMemberArticles } from '@/lib/articles/access';
import { getOwnMemberArticle } from '@/lib/articles/member-article-queries';
import { getAuthenticatedUser } from '@/lib/auth';

import { PageLayout } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { MemberArticleForm } from '../../_components/MemberArticleForm';
import { toMemberArticleStatus } from '../../_lib/status';

type Props = {
  params: Promise<{ locale: Locale; id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  return createPageMetadata({
    params: Promise.resolve({ locale }),
    namespace: 'memberArticles',
    titleKey: 'editTitle',
    path: `mypage/articles/${encodeURIComponent(id)}/edit`,
    omitDescription: true,
    noIndex: true,
  });
}

export default async function EditMemberArticlePage({ params }: Props) {
  const { locale, id } = await params;
  const user = await getAuthenticatedUser();
  if (!canWriteMemberArticles(user.id)) notFound();

  const [t, article] = await Promise.all([
    getTranslations({ locale, namespace: 'memberArticles' }),
    getOwnMemberArticle(id, user.id),
  ]);
  if (!article) notFound();

  const status = toMemberArticleStatus(article.status);

  return (
    <PageLayout
      title={t('editTitle')}
      locale={locale}
      breadcrumb={[
        { label: t('breadcrumbMypage'), href: '/mypage' },
        { label: t('pageTitle'), href: '/mypage/articles' },
        { label: t('editTitle') },
      ]}
    >
      {status === 'removed' ? (
        <p className="rounded-md border border-border bg-muted p-4 text-sm text-foreground">
          {t('errors.removedByModeration')}
        </p>
      ) : (
        <MemberArticleForm
          articleId={article.id}
          initialTitle={article.title}
          initialContentJson={article.contentJson}
          initialStatus={status}
          locale={locale}
        />
      )}
    </PageLayout>
  );
}
