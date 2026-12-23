/**
 * Admin Chunks (管理画面 チャンク管理, `/admin/chunks`)
 *
 * @description
 * Paginated table of chunks with board thumbnails and a delete action.
 */
import { AdminDataTable } from '@/app/admin/_components/AdminDataTable';
import { AdminExternalLink } from '@/app/admin/_components/AdminExternalLink';
import { AdminListSummary } from '@/app/admin/_components/AdminListSummary';
import { AdminPageLayout } from '@/app/admin/_components/AdminPageLayout';
import { AdminPaginationNav } from '@/app/admin/_components/AdminPaginationNav';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import { formatDateTime } from '@/app/admin/_lib/format';

import { countChunks, listChunks } from '@/lib/chunks/queries';
import { truncateContent } from '@/lib/content/truncate-content';
import { pageSearchParamsCache } from '@/lib/page-search-params';
import { DEFAULT_PAGE_SIZE, getPaginationParams } from '@/lib/pagination';
import { BoardThumbnail } from '@/lib/positions/ui/BoardThumbnail';

import { DeleteChunkButton } from './_components/DeleteChunkButton';

/** Description budget for the table cell, which is itself `max-w-xs truncate`. */
const DESCRIPTION_CELL_LENGTH = 80;

export default async function AdminChunksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const { page } = await pageSearchParamsCache.parse(searchParams);

  const totalCount = await countChunks({});

  const { currentPage, totalPages, limit, offset } = getPaginationParams(
    page,
    totalCount,
    DEFAULT_PAGE_SIZE
  );

  const rows = await listChunks({ limit, offset });

  const buildHref = buildAdminListHref('/admin/chunks');

  return (
    <AdminPageLayout breadcrumbs={[{ label: 'Chunks' }]}>
      <AdminListSummary
        currentPage={currentPage}
        pageSize={DEFAULT_PAGE_SIZE}
        shownCount={rows.length}
        totalCount={totalCount}
        itemLabel="chunks"
      />

      <AdminDataTable
        headers={['Title', 'Board', 'Description', 'Created At', 'Actions']}
        items={rows}
        emptyMessage="No chunks found"
        renderRow={(chunk) => (
          <tr key={chunk.id} className="border-t border-border">
            <td className="px-4 py-3">
              <AdminExternalLink path={`/chunks/${chunk.slug}`}>
                <span className="font-medium">{chunk.title}</span>
              </AdminExternalLink>
            </td>
            <td className="px-4 py-3">
              <BoardThumbnail fen={chunk.representativeFen} className="w-20 h-20" />
            </td>
            <td className="px-4 py-3 text-muted-foreground max-w-xs truncate">
              {chunk.description
                ? truncateContent(chunk.description, DESCRIPTION_CELL_LENGTH)
                : '-'}
            </td>
            <td className="px-4 py-3 text-muted-foreground text-sm">
              {formatDateTime(chunk.createdAt)}
            </td>
            <td className="px-4 py-3">
              <DeleteChunkButton id={chunk.id} title={chunk.title} />
            </td>
          </tr>
        )}
      />

      <AdminPaginationNav currentPage={currentPage} totalPages={totalPages} buildHref={buildHref} />
    </AdminPageLayout>
  );
}
