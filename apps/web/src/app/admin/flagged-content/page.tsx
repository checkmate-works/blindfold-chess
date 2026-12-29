/**
 * Flagged Content (自動検査で検出されたコンテンツ, `/admin/flagged-content`)
 *
 * @description
 * The review queue of what the automated checks flagged: who wrote it, what
 * it says or shows, and what it was flagged for, one tab per kind
 * (`?kind=avatar|bio|post|game|game_comment|chunk|chunk_edit_request|problem|problem_revision|article`,
 * posts by default). It lists what is flagged now, so an item leaves when it
 * is removed, allowed or edited. Whether the checks are running is
 * `/admin/content-checks`.
 *
 * @flow
 * 1. A check flags something; a notification on the bell links to its tab.
 * 2. The moderator reads it here and either removes it (for an avatar or a
 *    bio, resets the profile; a member article is taken down, not deleted)
 *    or allows it, with a reason for the audit log. Removing an edit from a
 *    problem's history leaves the problem as it is. Banning the author is on the user page behind the author's name.
 * 3. An allowed item is shown in the app from then on; an edit sends it back
 *    to the checks.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import { formatDateTime } from '@/app/admin/_lib/format';
import { createSearchParamsCache, parseAsInteger, parseAsStringLiteral } from 'nuqs/server';

import {
  FLAGGED_CONTENT_KINDS,
  type FlaggedContentKind,
  flaggedContentHref,
} from '@/lib/moderation/flagged-content/kinds';
import {
  type FlaggedContentItem,
  countFlaggedContent,
  listFlaggedContent,
} from '@/lib/moderation/flagged-content/queries';
import { countPages } from '@/lib/pagination';

import { AdminBadge } from '../_components/AdminBadge';
import { AdminDataTable } from '../_components/AdminDataTable';
import { AdminExternalLink } from '../_components/AdminExternalLink';
import { AdminPageLayout } from '../_components/AdminPageLayout';
import { AdminPaginationNav } from '../_components/AdminPaginationNav';
import { AdminUserLink } from '../_components/AdminUserLink';
import {
  type ActivityTargetLinkMap,
  activityTargetKey,
  resolveTargetLinks,
} from '../activity-log/_lib/target-links';
import { FlaggedItemActions } from './_components/FlaggedItemActions';
import { KIND_LABELS, flaggedReasonLabel, isLongText } from './_lib/display';

const PAGE_SIZE = 20;

const searchParamsCache = createSearchParamsCache({
  kind: parseAsStringLiteral(FLAGGED_CONTENT_KINDS).withDefault('post'),
  page: parseAsInteger.withDefault(1),
});

export default async function AdminFlaggedContentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const { kind, page } = await searchParamsCache.parse(searchParams);
  const currentPage = Math.max(1, page);

  const [t, counts, { rows, totalCount }] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'Admin' }),
    countFlaggedContent(),
    listFlaggedContent({ kind, page: currentPage, pageSize: PAGE_SIZE }),
  ]);
  const links = await resolveTargetLinks(
    rows.map((row) => ({ targetType: PUBLIC_LINK_TARGET_TYPES[kind], targetId: row.id }))
  );
  const totalPages = countPages(totalCount, PAGE_SIZE);

  return (
    <AdminPageLayout breadcrumbs={[{ label: 'Flagged content' }]}>
      <p className="mb-6 text-sm text-muted-foreground">
        Found by the automated checks, not reported by members: flagged content stays visible on the
        website and is hidden in the app until it is allowed here. Whether the checks are running is
        on{' '}
        <Link href="/admin/content-checks" className="text-primary underline">
          Content checks
        </Link>
        .
      </p>

      <nav aria-label="Kind of content" className="flex flex-wrap gap-2 mb-6">
        {FLAGGED_CONTENT_KINDS.map((value) => (
          <Link
            key={value}
            href={flaggedContentHref(value)}
            aria-current={kind === value ? 'page' : undefined}
            className={`px-3 py-1 rounded text-sm font-medium ${
              kind === value
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:opacity-80'
            }`}
          >
            {KIND_LABELS[value]} ({counts[value]})
          </Link>
        ))}
      </nav>

      <AdminDataTable
        headers={['Content', 'Flagged for', 'Author', 'Created', 'Links', 'Actions']}
        items={rows}
        pinLastColumn
        // Deciding the last item of a later page leaves that page empty.
        emptyMessage={totalCount > 0 ? 'Nothing on this page.' : 'Nothing flagged.'}
        renderRow={(row) => (
          <tr key={`${row.kind}:${row.id}`} className="border-t border-border align-top">
            <td className="px-4 py-3 max-w-md">
              {/*
                `wrap-anywhere`, unlike `break-words`, also lets the column
                shrink: a long unbroken string would otherwise hold it at its
                full width and push the other columns out of view.
              */}
              <div className="min-w-48 wrap-anywhere">
                <FlaggedContent item={row} />
              </div>
            </td>
            <td className="px-4 py-3">
              {row.reasons ? (
                <div className="flex flex-wrap gap-1">
                  {row.reasons.map((reason) => (
                    <AdminBadge key={reason} variant="caution">
                      {flaggedReasonLabel(row.kind, reason)}
                    </AdminBadge>
                  ))}
                </div>
              ) : (
                <span className="text-muted-foreground">Not recorded</span>
              )}
            </td>
            <td className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-1">
                <AdminUserLink
                  userId={row.authorId}
                  username={row.authorUsername}
                  deletedLabel={t('deletedUser')}
                  provisionalLabel={t('provisionalUser')}
                />
                {row.authorBanned && <AdminBadge variant="danger">Banned</AdminBadge>}
              </div>
            </td>
            <td className="px-4 py-3 text-muted-foreground">{formatDateTime(row.createdAt)}</td>
            <td className="px-4 py-3">
              <PublicLink item={row} links={links} />
            </td>
            <td className="px-4 py-3">
              <FlaggedItemActions kind={row.kind} id={row.id} version={row.version} />
            </td>
          </tr>
        )}
      />

      <AdminPaginationNav
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildAdminListHref('/admin/flagged-content', { kind })}
      />
    </AdminPageLayout>
  );
}

/**
 * The `resolveTargetLinks` type of each kind's public page. An avatar and a
 * bio are seen on the member's profile, which a banned member no longer has.
 * An edit request is read on its chunk's page, in the list of submitted
 * suggestions, and an edit of a problem on the problem's edit history page.
 */
const PUBLIC_LINK_TARGET_TYPES: Record<FlaggedContentKind, string> = {
  avatar: 'user',
  bio: 'user',
  post: 'topic_post',
  game: 'game',
  game_comment: 'game_comment',
  chunk: 'chunk',
  chunk_edit_request: 'chunk_edit_request',
  problem: 'position',
  problem_revision: 'problem_revision',
  position_edit_request: 'position_edit_request',
  article: 'article',
};

function PublicLink({ item, links }: { item: FlaggedContentItem; links: ActivityTargetLinkMap }) {
  const link = links.get(activityTargetKey(PUBLIC_LINK_TARGET_TYPES[item.kind], item.id));
  return link ? <AdminExternalLink path={link.path}>Public page</AdminExternalLink> : null;
}

/** The judged content in full; a long text is folded until it is opened. */
function FlaggedContent({ item }: { item: FlaggedContentItem }) {
  if (item.imageUrl) {
    return (
      <a href={item.imageUrl} target="_blank" rel="noopener noreferrer">
        {/*
          Plain <img>, as on the report detail page: Supabase Storage is not
          an optimizer remote pattern, and avatars are already size-capped.
        */}
        {/* oxlint-disable-next-line nextjs/no-img-element */}
        <img
          src={item.imageUrl}
          alt="Flagged avatar"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-32 w-auto rounded border border-border bg-muted object-contain"
        />
      </a>
    );
  }

  const text = item.text ?? '';
  if (!isLongText(text)) {
    return <p className="whitespace-pre-wrap">{text}</p>;
  }
  return (
    <details className="group">
      <summary className="cursor-pointer">
        <span className="text-primary underline group-open:hidden">Show all</span>
        <span className="hidden text-primary underline group-open:inline">Show less</span>
        <span className="mt-1 line-clamp-4 whitespace-pre-wrap group-open:hidden">{text}</span>
      </summary>
      <p className="mt-1 whitespace-pre-wrap">{text}</p>
    </details>
  );
}
