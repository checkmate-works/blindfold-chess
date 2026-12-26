/**
 * Chunks for the App (アプリ向けチャンク) — the catalogue of
 * piece-coordination patterns as the app is sent it: the list
 * (`GET /api/mobile/v1/chunks`), the viewer's own (`…/chunks/mine`), those
 * they liked (`…/chunks/liked`), one chunk's page (`…/chunks/[slug]`) and its
 * like. The writes are `chunk-writes.ts`; the edit requests,
 * `chunk-edit-requests.ts`.
 *
 * @description
 * A chunk's title and description are text a member wrote, so this is one
 * more place the app shows members' content, under the rules every such
 * place keeps (the table in `docs/moderation-runbook.md`, "What the mobile
 * app shows of other members"): it is never open signed out (the routes),
 * and another member's chunk is sent only when all of these hold:
 *
 * - **(a) Its current title and description passed the text check**
 *   (`chunkTextPassedSql`: the verdict `passed`, recorded for the very text
 *   the row now holds). A chunk never checked, flagged, or changed since its
 *   check (by its author or by an accepted edit request) is not sent until
 *   the check passes it.
 * - **(b) Its author can be named**: an account, a public profile with a
 *   username, and no suspension. A chunk whose author deleted their account
 *   stays in the web's catalogue with no author; the app does not send it,
 *   since nobody could be blocked for it.
 * - **(c) The viewer and the author are not in a block relationship**,
 *   either way.
 * - **(d) The viewer has no open report on it.**
 *
 * The viewer's own chunk is exempt from (a) everywhere, with `self: true`
 * and `checked` the real verdict, so a chunk just written or edited does not
 * look gone; the app marks it "In review". Unlike a published game, it is in
 * the main list too: the list is where a member looks for the chunk they
 * just made, and showing them their own words shows nobody anything another
 * member wrote.
 *
 * Both statuses are sent. A `draft` is already public on the web ("Feedback
 * wanted"): the status says whether the author still takes edit requests,
 * not whether the chunk may be seen.
 *
 * @design Filtered in SQL, and again on the row
 * The rules are the `WHERE` of every read ({@link chunkShownToViewerSql}),
 * so a page of the list is a page of chunks the viewer may see. Each row
 * also carries the facts the rules read, and {@link toMobileChunkSummary}
 * refuses one that breaks a rule, so a query change that loosens the `WHERE`
 * cannot put a chunk on the wire.
 *
 * @design Built field by field
 * The summary picks each field, so the text check's columns and the stored
 * avatar never reach the wire by being spread. The board's arrows and
 * circles go through `parseBoardAnnotations`, which keeps only squares and
 * the four colours: they hold no text.
 */
import type {
  MobileChunkDetail,
  MobileChunkFilter,
  MobileChunkProblem,
  MobileChunkSummary,
  MobileChunksPage,
  MobileLikeState,
} from '@blindfold-chess/features/mobile-api';
import { type SQL, and, asc, desc, eq, exists, inArray, isNull, not, or, sql } from 'drizzle-orm';
import 'server-only';

import { parseBoardAnnotations } from '@/lib/board-annotations/parse';
import { getViewerPendingEditRequestForChunk } from '@/lib/chunk-edit-requests/queries';
import { CHUNK_LIKE_TARGET, chunkLikeTarget } from '@/lib/chunks/like-actions';
import { getFeedbackTopicsForChunk } from '@/lib/chunks/queries';
import { isChunkStatus } from '@/lib/chunks/validation';
import { db } from '@/lib/db';
import { toggleEntityLikeForUser } from '@/lib/db/like-actions';
import { getLikeMeta, getLikeMetaMap } from '@/lib/db/like-queries';
import { countRows } from '@/lib/db/list-query';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import {
  chunkTextPassedSql,
  chunks,
  likes,
  positionChunks,
  positions,
  profiles,
} from '@/lib/db/schema';
import { getBlockedUserIds } from '@/lib/moderation/block';

import { countShownPendingEditRequests } from './chunk-edit-requests';
import { isNameableMember, nameableMemberSql } from './nameable-member';
import { offeredProblemsSql } from './offered-problem';
import { toMobilePlayer } from './player';
import { listMobileSharedGamesLinkingChunk } from './shared-games';
import { viewerOpenReportSql } from './viewer-open-report';

/** Chunks per page of every list here. */
export const MOBILE_CHUNKS_PER_PAGE = 20;

/** One chunk as a query hands it back, before the viewer is applied. */
export type ChunkRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  representativeFen: string;
  annotations: unknown;
  status: string;
  createdAt: Date;
  /** `null` once the author's account is deleted. */
  authorId: string | null;
  /** `null` when the author's profile is private or deleted. */
  username: string | null;
  displayName: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  /** The author's account is suspended. */
  banned: boolean;
  /** The text check passed the current title and description. */
  textPassed: boolean;
  /** The viewer has an open report on this chunk. */
  reportedByViewer: boolean;
};

/**
 * Whether `row` may be shown to `viewerId` by the module TSDoc's rules, the
 * same rules {@link chunkShownToViewerSql} applies in SQL.
 */
export function isChunkShownTo(
  row: ChunkRow,
  viewerId: string,
  blockedIds: readonly string[]
): boolean {
  if (row.authorId === viewerId) return true;
  if (row.reportedByViewer) return false;
  return row.textPassed && isNameableMember({ ...row, userId: row.authorId }, new Set(blockedIds));
}

/**
 * The summary the app is sent for `row`, or `undefined` when `viewerId` may
 * not be shown it. The viewer's own chunk has no `author` (the app names the
 * viewer from the account it holds) and `checked` its real verdict.
 */
export function toMobileChunkSummary(
  row: ChunkRow,
  viewerId: string,
  blockedIds: readonly string[],
  like: { likeCount: number; liked: boolean }
): MobileChunkSummary | undefined {
  if (!isChunkShownTo(row, viewerId, blockedIds)) return undefined;
  const self = row.authorId === viewerId;
  const annotations = parseBoardAnnotations(row.annotations);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    representativeFen: row.representativeFen,
    annotations: {
      arrows: annotations.arrows.map(({ from, to, color }) => ({ from, to, color })),
      circles: annotations.circles.map(({ square, color }) => ({ square, color })),
    },
    // An unknown stored status reads as published, as on the web: it must
    // not offer edit requests for a state this code does not know.
    status: isChunkStatus(row.status) ? row.status : 'published',
    createdAt: row.createdAt.toISOString(),
    likeCount: like.likeCount,
    liked: like.liked,
    author: self ? null : toMobilePlayer({ ...row, userId: row.authorId }),
    self,
    checked: row.textPassed,
  };
}

/**
 * The `WHERE` of every read here: a live chunk that `viewerId` may be shown
 * by the module TSDoc's rules. Needs `profiles` left-joined on
 * `presentableProfileJoinOn(chunks.userId)`, so that a private or deleted
 * profile joins as no profile and fails through its missing username.
 */
export function chunkShownToViewerSql(viewerId: string, blockedIds: readonly string[]): SQL {
  return and(
    isNull(chunks.deletedAt),
    or(
      eq(chunks.userId, viewerId),
      and(
        chunkTextPassedSql(),
        nameableMemberSql(chunks.userId, blockedIds),
        not(viewerOpenReportSql(viewerId, 'chunk', chunks.id))
      )
    )
  ) as SQL;
}

function chunkColumns(viewerId: string) {
  return {
    id: chunks.id,
    slug: chunks.slug,
    title: chunks.title,
    description: chunks.description,
    representativeFen: chunks.representativeFen,
    annotations: chunks.annotations,
    status: chunks.status,
    createdAt: chunks.createdAt,
    authorId: chunks.userId,
    username: profiles.username,
    displayName: profiles.displayName,
    checkedAvatarUrl: checkedAvatarUrlOrNull(),
    bannedAt: profiles.bannedAt,
    textPassed: chunkTextPassedSql(),
    reportedByViewer: viewerOpenReportSql(viewerId, 'chunk', chunks.id),
  };
}

type ChunkQueryRow = Omit<ChunkRow, 'banned' | 'textPassed' | 'reportedByViewer'> & {
  bannedAt: Date | null;
  textPassed: boolean | null;
  reportedByViewer: unknown;
};

function toChunkRow({ bannedAt, textPassed, reportedByViewer, ...row }: ChunkQueryRow): ChunkRow {
  return {
    ...row,
    banned: bannedAt !== null,
    // SQL NULL (no verdict yet) is not a pass.
    textPassed: textPassed === true,
    reportedByViewer: reportedByViewer === true,
  };
}

/** The summaries the app is sent from `rows`, with their likes. */
async function toSummaries(
  rows: readonly ChunkQueryRow[],
  viewerId: string,
  blockedIds: readonly string[]
): Promise<MobileChunkSummary[]> {
  const likeMeta = await getLikeMetaMap(
    CHUNK_LIKE_TARGET,
    rows.map((row) => row.id),
    viewerId
  );
  return rows.flatMap((row) => {
    const meta = likeMeta.get(row.id);
    const summary = toMobileChunkSummary(toChunkRow(row), viewerId, blockedIds, {
      likeCount: meta?.likeCount ?? 0,
      liked: meta?.likedByMe ?? false,
    });
    return summary ? [summary] : [];
  });
}

/** Reads one page of the chunks `viewerId` may be shown that `where` narrows to. */
async function readPage(
  viewerId: string,
  { where, orderBy, page }: { where?: SQL; orderBy: SQL[]; page: number }
): Promise<MobileChunksPage> {
  const blockedIds = await getBlockedUserIds(viewerId);
  // One row past the page says whether there is a next one.
  const rows = await db
    .select(chunkColumns(viewerId))
    .from(chunks)
    .leftJoin(profiles, presentableProfileJoinOn(chunks.userId))
    .where(and(where, chunkShownToViewerSql(viewerId, blockedIds)))
    .orderBy(...orderBy)
    .limit(MOBILE_CHUNKS_PER_PAGE + 1)
    .offset((page - 1) * MOBILE_CHUNKS_PER_PAGE);
  return {
    chunks: await toSummaries(rows.slice(0, MOBILE_CHUNKS_PER_PAGE), viewerId, blockedIds),
    page,
    hasMore: rows.length > MOBILE_CHUNKS_PER_PAGE,
  };
}

const newestFirst = (): SQL[] => [desc(chunks.createdAt), desc(chunks.id)];

/** One page of the catalogue for `viewerId`, newest first, as the web lists it. */
export function listMobileChunks(
  viewerId: string,
  options: { filter: MobileChunkFilter; page: number }
): Promise<MobileChunksPage> {
  return readPage(viewerId, {
    where: options.filter === 'all' ? undefined : eq(chunks.status, options.filter),
    orderBy: newestFirst(),
    page: options.page,
  });
}

/**
 * The chunks of `ids` that `viewerId` may be shown, by id, under the rules of
 * every list here (the viewer's own checked or not). An id the viewer may not
 * be shown is absent from the map.
 *
 * `blockedIds` is the caller's own read of the viewer's blocks, so that every
 * part of the answer it builds applies the same ones.
 */
export async function readMobileChunksByIds(
  viewerId: string,
  ids: readonly string[],
  blockedIds: readonly string[]
): Promise<ReadonlyMap<string, MobileChunkSummary>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select(chunkColumns(viewerId))
    .from(chunks)
    .leftJoin(profiles, presentableProfileJoinOn(chunks.userId))
    .where(and(inArray(chunks.id, [...ids]), chunkShownToViewerSql(viewerId, blockedIds)));
  const summaries = await toSummaries(rows, viewerId, blockedIds);
  return new Map(summaries.map((chunk) => [chunk.id, chunk]));
}

/** One page of the viewer's own chunks, of either status, checked or not. */
export function listOwnMobileChunks(viewerId: string, page: number): Promise<MobileChunksPage> {
  return readPage(viewerId, {
    where: eq(chunks.userId, viewerId),
    orderBy: newestFirst(),
    page,
  });
}

/** How many live chunks `viewerId` has written. */
export function countOwnMobileChunks(viewerId: string): Promise<number> {
  return countRows(chunks, and(eq(chunks.userId, viewerId), isNull(chunks.deletedAt)));
}

/** SQL: the viewer's like on the chunk of the outer query. */
function viewerLikeOnChunkSql(viewerId: string): SQL {
  return and(
    eq(likes.userId, viewerId),
    eq(likes.targetType, CHUNK_LIKE_TARGET),
    eq(likes.targetId, chunks.id)
  ) as SQL;
}

/**
 * One page of the chunks the viewer liked, the latest like first. A chunk
 * they may no longer be shown (deleted, reported by them, its author
 * blocked) leaves the list though the like stays, so every row opens.
 */
export function listLikedMobileChunks(viewerId: string, page: number): Promise<MobileChunksPage> {
  const likedAt = db
    .select({ at: likes.createdAt })
    .from(likes)
    .where(viewerLikeOnChunkSql(viewerId));
  return readPage(viewerId, {
    where: exists(likedAt),
    orderBy: [sql`(${likedAt}) desc`, desc(chunks.id)],
    page,
  });
}

/** When the viewer made the latest like {@link listLikedMobileChunks} shows. */
export async function latestLikedChunkAt(viewerId: string): Promise<Date | undefined> {
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await db
    .select({ at: likes.createdAt })
    .from(likes)
    .innerJoin(chunks, viewerLikeOnChunkSql(viewerId))
    .leftJoin(profiles, presentableProfileJoinOn(chunks.userId))
    .where(chunkShownToViewerSql(viewerId, blockedIds))
    .orderBy(desc(likes.createdAt))
    .limit(1);
  return row?.at;
}

/** A chunk `viewerId` may be shown, with what the routes that act on it need. */
export type ShownChunk = { row: ChunkRow; blockedIds: string[] };

/**
 * The chunk `slug` when `viewerId` may be shown it, or `undefined` for every
 * other chunk, whatever the reason, so no answer built on it tells a viewer
 * that a hidden chunk exists or that its author blocked them.
 */
export async function readShownChunk(
  viewerId: string,
  slug: string
): Promise<ShownChunk | undefined> {
  if (!slug) return undefined;
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await db
    .select(chunkColumns(viewerId))
    .from(chunks)
    .leftJoin(profiles, presentableProfileJoinOn(chunks.userId))
    .where(and(eq(chunks.slug, slug), chunkShownToViewerSql(viewerId, blockedIds)))
    .limit(1);
  return row ? { row: toChunkRow(row), blockedIds } : undefined;
}

/**
 * The problems that link the chunk, among those the app offers `viewerId`
 * (`offeredProblemsSql`: featured by an operator, or the viewer's own).
 * Another member's problem that is not featured has an unchecked title and
 * no page in the app, so it is left out, however many link the chunk on the
 * web.
 */
async function readLinkedProblems(
  viewerId: string,
  chunkId: string
): Promise<MobileChunkProblem[]> {
  const rows = await db
    .select({ id: positions.id, type: positions.type, title: positions.title, fen: positions.fen })
    .from(positionChunks)
    .innerJoin(positions, eq(positions.id, positionChunks.positionId))
    .where(
      and(
        eq(positionChunks.chunkId, chunkId),
        or(offeredProblemsSql('puzzle', viewerId), offeredProblemsSql('memory', viewerId))
      )
    )
    .orderBy(desc(positions.createdAt), asc(positions.id));
  return rows.map(({ id, type, title, fen }) => ({
    id,
    kind: type === 'puzzle' ? 'puzzle' : 'memoryPosition',
    title,
    fen,
  }));
}

/**
 * The chunk `slug`'s page for `viewerId`, or `undefined` when it may not be
 * shown. `locale` is the language of the linked games' opening names.
 */
export async function getMobileChunk(
  viewerId: string,
  slug: string,
  locale: string
): Promise<MobileChunkDetail | undefined> {
  const shown = await readShownChunk(viewerId, slug);
  if (!shown) return undefined;
  const { row, blockedIds } = shown;
  const owner = row.authorId === viewerId;
  const draft = row.status === 'draft';

  const [likeMeta, feedbackTopics, problems, games, pendingEditRequestCount] = await Promise.all([
    getLikeMeta(CHUNK_LIKE_TARGET, row.id, viewerId),
    draft ? getFeedbackTopicsForChunk(row.id) : [],
    readLinkedProblems(viewerId, row.id),
    listMobileSharedGamesLinkingChunk(viewerId, row.id, locale),
    !draft
      ? 0
      : owner
        ? countShownPendingEditRequests(viewerId, row.id, blockedIds)
        : getViewerPendingEditRequestForChunk(row.id, viewerId).then((id) => (id ? 1 : 0)),
  ]);
  const summary = toMobileChunkSummary(row, viewerId, blockedIds, {
    likeCount: likeMeta.likeCount,
    liked: likeMeta.likedByMe,
  });
  if (!summary) return undefined;
  return { ...summary, feedbackTopics, problems, games, pendingEditRequestCount };
}

/**
 * Sets the member's like on the chunk `slug` to `liked` and answers the
 * result, or `notFound` for a chunk the app would not show them: a chunk is
 * liked from the app only where it is shown. Asking for the state the like
 * is already in changes nothing, so a retried request cannot undo itself. A
 * fresh like goes through the web's toggle, so it notifies the author as a
 * like on the web does.
 *
 * The caller has authenticated the member and charged the like rate limit
 * (`authorizeLiker`).
 */
export async function setMobileChunkLike(
  userId: string,
  slug: string,
  liked: boolean
): Promise<MobileLikeState | { error: string }> {
  const shown = await readShownChunk(userId, slug);
  if (!shown) return { error: 'notFound' };
  const { id } = shown.row;
  const current = await getLikeMeta(CHUNK_LIKE_TARGET, id, userId);
  if (current.likedByMe === liked) {
    return { liked: current.likedByMe, likeCount: current.likeCount };
  }
  return toggleEntityLikeForUser(userId, chunkLikeTarget(id));
}
