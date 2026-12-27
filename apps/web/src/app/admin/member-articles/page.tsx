/**
 * Admin Member Articles (管理画面 会員記事, `/admin/member-articles`)
 *
 * @description
 * Every article a member wrote, in any status, most recently updated first,
 * with a way to take one down with a reason.
 *
 * Taking an article down sets its status to `removed` and writes a
 * `remove_article` audit entry; the row is kept. A removed article is listed
 * like any other but has no take-down button, and only a published one links
 * to its public page. Editorial articles are not here: they are edited on
 * `/admin/articles`, and are never moderated.
 *
 * The admin article editor (`/admin/articles/[id]/edit`) still opens a member
 * article's id if one is typed in. That is left open on purpose: only an admin
 * can reach it, and saving there keeps the article's origin and author.
 */
import { getTranslations } from 'next-intl/server';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import { formatDateTime } from '@/app/admin/_lib/format';
import { isPublishedRow } from '@/app/admin/_lib/is-published-row';

import { ARTICLE_STATUS_REMOVED } from '@/lib/articles/constants';
import { pageSearchParamsCache } from '@/lib/page-search-params';

import { AdminBadge, type AdminBadgeVariant } from '../_components/AdminBadge';
import { AdminDataTable } from '../_components/AdminDataTable';
import { AdminExternalLink } from '../_components/AdminExternalLink';
import { AdminListSummary } from '../_components/AdminListSummary';
import { AdminPageLayout } from '../_components/AdminPageLayout';
import { AdminPaginationNav } from '../_components/AdminPaginationNav';
import { AdminUserLink } from '../_components/AdminUserLink';
import { RemoveMemberArticleButton } from './_components/RemoveMemberArticleButton';
import { getMemberArticleListPage, isRemovable } from './_lib/queries';

const STATUS_BADGES: Record<string, { variant: AdminBadgeVariant; labelKey: string }> = {
  published: { variant: 'success', labelKey: 'memberArticles.statuses.published' },
  draft: { variant: 'warning', labelKey: 'memberArticles.statuses.draft' },
  [ARTICLE_STATUS_REMOVED]: { variant: 'danger', labelKey: 'memberArticles.statuses.removed' },
};

export default async function AdminMemberArticlesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const { page } = await pageSearchParamsCache.parse(searchParams);
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });

  const { rows, totalCount, currentPage, totalPages, pageSize } =
    await getMemberArticleListPage(page);

  const buildHref = buildAdminListHref('/admin/member-articles');

  return (
    <AdminPageLayout breadcrumbs={[{ label: t('memberArticles.title') }]}>
      <AdminListSummary
        currentPage={currentPage}
        pageSize={pageSize}
        shownCount={rows.length}
        totalCount={totalCount}
        itemLabel={t('memberArticles.itemLabel')}
      />

      <AdminDataTable
        headers={[
          t('memberArticles.columns.title'),
          t('memberArticles.columns.author'),
          t('memberArticles.columns.status'),
          t('memberArticles.columns.publishedAt'),
          t('memberArticles.columns.publicPage'),
          t('memberArticles.columns.actions'),
        ]}
        items={rows}
        emptyMessage={t('memberArticles.noArticlesFound')}
        renderRow={(row) => {
          const badge = row.status ? STATUS_BADGES[row.status] : undefined;
          return (
            <tr key={row.id} className="border-t border-border">
              <td className="px-4 py-3 font-medium">{row.title}</td>
              <td className="px-4 py-3">
                <AdminUserLink
                  userId={row.authorId}
                  username={row.authorUsername}
                  deletedLabel={t('deletedUser')}
                  provisionalLabel={t('provisionalUser')}
                />
              </td>
              <td className="px-4 py-3">
                <AdminBadge variant={badge?.variant ?? 'neutral'}>
                  {badge ? t(badge.labelKey) : (row.status ?? '—')}
                </AdminBadge>
              </td>
              <td className="px-4 py-3 text-muted-foreground">{formatDateTime(row.publishedAt)}</td>
              <td className="px-4 py-3">
                {isPublishedRow(row) ? (
                  <AdminExternalLink path={`/articles/${row.slug}`}>
                    {t('memberArticles.viewPublic')}
                  </AdminExternalLink>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-3">
                {isRemovable(row) && (
                  <RemoveMemberArticleButton
                    articleId={row.id}
                    labels={{
                      button: t('memberArticles.removeModal.button'),
                      title: t('memberArticles.removeModal.title'),
                      target: row.title,
                      description: t('memberArticles.removeModal.description'),
                      reasonLabel: t('memberArticles.removeModal.reasonLabel'),
                      reasonPlaceholder: t('memberArticles.removeModal.reasonPlaceholder'),
                      cancel: t('memberArticles.removeModal.cancel'),
                      confirm: t('memberArticles.removeModal.confirm'),
                      reasonRequired: t('memberArticles.removeModal.reasonRequired'),
                    }}
                  />
                )}
              </td>
            </tr>
          );
        }}
      />

      <AdminPaginationNav currentPage={currentPage} totalPages={totalPages} buildHref={buildHref} />
    </AdminPageLayout>
  );
}
