/**
 * Member articles for the app (アプリの会員記事) — one member article and
 * the list of those a member published, as
 * `GET /api/mobile/v1/member-articles/[slug]` and
 * `…/members/[username]/articles` send them.
 *
 * @description
 * One of the places the app shows what another member wrote, under the
 * rules every such place follows (`docs/moderation-runbook.md`, "What the
 * mobile app shows of other members"). Another member's article is sent
 * only when all of these hold:
 *
 * - it is published and not taken down (`publiclyVisibleMemberArticle`);
 * - the text check passed its current title, excerpt and body
 *   (`articleTextPassedSql`: an article never checked, flagged, or saved
 *   since its check is not sent);
 * - its author can be named to the viewer (`nameableMemberSql`: a live
 *   public profile, not suspended, no block between the two either way).
 *   The web shows an article whose author is gone under "anonymous"; the
 *   app does not show it at all, because a member who cannot be named
 *   cannot be blocked;
 * - the viewer has no open report on it (`viewerOpenReportSql`), so a
 *   reported article leaves the reporter's screens at once.
 *
 * The viewer's own published article is sent whatever the check says,
 * `self: true` and `checked` the real verdict, so it does not look gone
 * right after it is published; the app marks it "In review". Drafts are
 * not sent to anyone: writing and editing stay on the web.
 *
 * @design The body holds no image, embed or link
 * The text check reads text. An uploaded image has no content check, an
 * embed is another site's content, and nothing checks where a link leads;
 * `toMobileArticleBlocks` leaves all three out for a member article and
 * marks the first two as omitted, so the app can say so.
 */
import type {
  MobileMemberArticle,
  MobileMemberArticleSummary,
  MobileMemberArticlesPage,
} from '@blindfold-chess/features/mobile-api';
import { type SQL, and, desc, eq, inArray, not, or } from 'drizzle-orm';
import 'server-only';

import { articleTextPassedSql, articles, db, profiles } from '@/lib/db';
import { publiclyVisibleMemberArticle } from '@/lib/db/articles-visibility';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import { getBlockedUserIds } from '@/lib/moderation/block';

import { toMobileArticleBlocks } from './article-blocks';
import { isNameableMember, nameableMemberSql } from './nameable-member';
import { toMobilePlayer } from './player';
import { viewerOpenReportSql } from './viewer-open-report';

export const MOBILE_MEMBER_ARTICLES_PER_PAGE = 20;

/** A member article's row as the queries here hand it back. */
export type MemberArticleRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  publishedAt: Date | null;
  authorId: string | null;
  /** `null` when the author's profile is private or deleted. */
  username: string | null;
  displayName: string | null;
  checkedAvatarUrl: string | null;
  banned: boolean;
  textPassed: boolean;
  reportedByViewer: boolean;
};

/**
 * Whether `row` may be shown to `viewerId` by the module TSDoc's rules, the
 * same rules {@link memberArticleShownToViewerSql} applies in SQL. Stated
 * twice so that a row which reached the mapper by any other query is still
 * dropped.
 */
export function isMemberArticleShownTo(
  row: MemberArticleRow,
  viewerId: string,
  blockedIds: readonly string[]
): boolean {
  if (row.publishedAt === null || row.reportedByViewer) return false;
  if (row.authorId === viewerId) return true;
  return (
    row.textPassed &&
    isNameableMember(
      { userId: row.authorId, username: row.username, banned: row.banned },
      new Set(blockedIds)
    )
  );
}

/** The list row the app is sent for `row`, or `undefined` when the viewer may not be shown it. */
export function toMobileMemberArticleSummary(
  row: MemberArticleRow,
  viewerId: string,
  blockedIds: readonly string[]
): MobileMemberArticleSummary | undefined {
  if (!isMemberArticleShownTo(row, viewerId, blockedIds) || row.publishedAt === null) {
    return undefined;
  }
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    publishedAt: row.publishedAt.toISOString(),
    self: row.authorId === viewerId,
    checked: row.textPassed,
  };
}

/** The article's page for `viewerId`, or `undefined` when it may not be shown. */
export function toMobileMemberArticle(
  row: MemberArticleRow & { contentJson: unknown },
  viewerId: string,
  blockedIds: readonly string[]
): MobileMemberArticle | undefined {
  const summary = toMobileMemberArticleSummary(row, viewerId, blockedIds);
  if (!summary) return undefined;
  return {
    ...summary,
    id: row.id,
    author: summary.self ? null : toMobilePlayer({ ...row, userId: row.authorId }),
    body: { format: 'blocks', blocks: toMobileArticleBlocks(row.contentJson, 'member') },
  };
}

/**
 * The `WHERE` of every read here: a published member article `viewerId` may be
 * shown. Needs `profiles` left-joined on `presentableProfileJoinOn`, so that
 * a private or deleted profile joins as no profile and fails through its
 * missing username.
 */
export function memberArticleShownToViewerSql(
  viewerId: string,
  blockedIds: readonly string[]
): SQL {
  return and(
    publiclyVisibleMemberArticle(),
    not(viewerOpenReportSql(viewerId, 'article', articles.id)),
    or(
      eq(articles.authorId, viewerId),
      and(articleTextPassedSql(), nameableMemberSql(articles.authorId, blockedIds))
    )
  ) as SQL;
}

function rowColumns(viewerId: string) {
  return {
    id: articles.id,
    slug: articles.slug,
    title: articles.title,
    excerpt: articles.excerpt,
    publishedAt: articles.publishedAt,
    authorId: articles.authorId,
    username: profiles.username,
    displayName: profiles.displayName,
    checkedAvatarUrl: checkedAvatarUrlOrNull(),
    bannedAt: profiles.bannedAt,
    textPassed: articleTextPassedSql(),
    reportedByViewer: viewerOpenReportSql(viewerId, 'article', articles.id),
  };
}

type QueryRow = Omit<MemberArticleRow, 'banned' | 'textPassed'> & {
  bannedAt: Date | null;
  /** SQL NULL for an article never checked: its verdict column is NULL. */
  textPassed: boolean | null;
};

function toRow<T extends QueryRow>(row: T): Omit<T, 'textPassed'> & MemberArticleRow {
  return { ...row, banned: row.bannedAt !== null, textPassed: row.textPassed === true };
}

/**
 * One page of the member articles `authorId` published, newest first, as
 * `viewerId` may see them: every one of the viewer's own, and of another
 * member's only those the module TSDoc allows. A page past the end is
 * empty, `hasMore` false.
 *
 * The caller has already decided that the viewer may be shown this member
 * (`findMobileMemberId`); the conditions are applied again per article here
 * all the same.
 */
export async function listMobileMemberArticlesByAuthor(
  viewerId: string,
  authorId: string,
  page: number
): Promise<MobileMemberArticlesPage> {
  const blockedIds = await getBlockedUserIds(viewerId);
  const rows = await db
    .select(rowColumns(viewerId))
    .from(articles)
    .leftJoin(profiles, presentableProfileJoinOn(articles.authorId))
    .where(
      and(eq(articles.authorId, authorId), memberArticleShownToViewerSql(viewerId, blockedIds))
    )
    .orderBy(desc(articles.publishedAt), desc(articles.id))
    .limit(MOBILE_MEMBER_ARTICLES_PER_PAGE + 1)
    .offset((page - 1) * MOBILE_MEMBER_ARTICLES_PER_PAGE);
  const summaries = rows
    .slice(0, MOBILE_MEMBER_ARTICLES_PER_PAGE)
    .map((row) => toMobileMemberArticleSummary(toRow(row), viewerId, blockedIds));
  return {
    articles: summaries.filter((s): s is MobileMemberArticleSummary => s !== undefined),
    page,
    hasMore: rows.length > MOBILE_MEMBER_ARTICLES_PER_PAGE,
  };
}

/**
 * The member articles of `ids` that `viewerId` may be shown, by id, under the
 * module TSDoc's rules (the viewer's own checked or not). An id the viewer may
 * not be shown is absent from the map. Keyed by the article's id because the
 * summary itself carries only the slug.
 *
 * `blockedIds` is the caller's own read of the viewer's blocks, so that every
 * part of the answer it builds applies the same ones.
 */
export async function readMobileMemberArticlesByIds(
  viewerId: string,
  ids: readonly string[],
  blockedIds: readonly string[]
): Promise<ReadonlyMap<string, MobileMemberArticleSummary>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select(rowColumns(viewerId))
    .from(articles)
    .leftJoin(profiles, presentableProfileJoinOn(articles.authorId))
    .where(
      and(inArray(articles.id, [...ids]), memberArticleShownToViewerSql(viewerId, blockedIds))
    );
  return new Map(
    rows.flatMap((row) => {
      const summary = toMobileMemberArticleSummary(toRow(row), viewerId, blockedIds);
      return summary ? [[row.id, summary] as const] : [];
    })
  );
}

/**
 * The member article `slug` names for `viewerId`, or `undefined` for every
 * article the viewer may not be shown, whatever the reason, so the answer
 * never tells a viewer that a member blocked them or that a check flagged
 * an article. A member article has one row (no translations), so the slug
 * alone names it.
 */
export async function getMobileMemberArticle(
  viewerId: string,
  slug: string
): Promise<MobileMemberArticle | undefined> {
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await db
    .select({ ...rowColumns(viewerId), contentJson: articles.contentJson })
    .from(articles)
    .leftJoin(profiles, presentableProfileJoinOn(articles.authorId))
    .where(and(eq(articles.slug, slug), memberArticleShownToViewerSql(viewerId, blockedIds)))
    .limit(1);
  return row ? toMobileMemberArticle(toRow(row), viewerId, blockedIds) : undefined;
}
