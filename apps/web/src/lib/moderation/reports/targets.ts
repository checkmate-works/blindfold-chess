import { type SQL, and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import 'server-only';

import { ARTICLE_STATUS_REMOVED } from '@/lib/articles/constants';
import { CHUNK_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/chunk-edit-requests/constants';
import { getChunkBySlug } from '@/lib/chunks/queries';
import {
  articleImages,
  articles,
  chunkEditRequests,
  chunks,
  db,
  gameComments,
  games,
  positionEditRequests,
  positions,
  postFenAttachments,
  postGameEmbedAttachments,
  postGamePgnAttachments,
  postImageAttachments,
  postVideoAttachments,
  profiles,
  topicPosts,
} from '@/lib/db';
import { isAnnouncementThreadVisibleTo } from '@/lib/db/announcement-comments';
import { publiclyVisibleArticle } from '@/lib/db/articles-visibility';
import { getPublicGameAuthorId } from '@/lib/db/games-read';
import { POSITION_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/position-edit-requests/constants';
import { POSITION_KINDS, getPositionKindForTopicType, isPositionKind } from '@/lib/positions/kind';
import { getPositionById } from '@/lib/positions/queries';
import { getRepertoireVisibleTo } from '@/lib/repertoires/queries';
import { profileContentColumns } from '@/lib/users/profile-content';
import { isValidUUID } from '@/lib/validations/uuid';

import type { ReportSnapshot, ReportSnapshotAttachment, ReportTargetType } from './types';

/**
 * Reading the thing a member reports (通報の対象): its author, a snapshot of
 * its content, and a hash that identifies that content.
 *
 * @design Two readers: one checks what the viewer may see, one does not
 *
 * `loadReportTarget` takes the viewer's id and returns the target only when
 * that viewer can see it right now — the target itself and the content it
 * hangs off (a comment's repertoire, a post's chunk or position, a game
 * comment's game). Anything else is `null`, the same answer as a target that
 * does not exist, so the report page cannot be used to tell the two apart.
 * The report page calls it when it renders and again when the report is
 * submitted, since visibility can change in between.
 *
 * The check lives here and not in the database because the app's database
 * connection does not go through RLS: the policies on `content_reports` (or on
 * `topic_posts`) cannot protect this path. Without it, a report page fed a
 * known id would show an excerpt of, say, a comment on a repertoire that has
 * since been made private or followers-only — which `topic_posts`' own RLS
 * policy hides from everyone but the owner.
 *
 * `loadReportTargetForAdmin` skips the visibility check and returns anything
 * not deleted. It is for the admin queue, which must show a report on content
 * that has since been made private, and is called only behind `requireAdmin`.
 *
 * Internally each target type has a reader that loads the row and builds the
 * snapshot, and returns the predicate deciding whether a viewer may see it;
 * the two exported functions differ only in whether they run that predicate.
 * The predicates reuse the queries the public pages use, so "may see" here
 * means what the page would show, not a rule written a second time.
 */

/** What a report is about, as the report page and the admin queue need it. */
export type ReportTarget = {
  /** The content's author (for a `user` target, that user); null once the author's account is gone. */
  authorId: string | null;
  /** The author's current username, for the "block this member" link. Never stored in the snapshot. */
  authorUsername: string | null;
  snapshot: ReportSnapshot;
  /** {@link hashReportSnapshot} of `snapshot`, stored as `content_reports.content_hash`. */
  contentHash: string;
};

type ReadTarget = {
  authorId: string | null;
  snapshot: ReportSnapshot;
  /** Whether `viewerId` can see the target and its parent content right now. */
  isVisibleTo: (viewerId: string) => Promise<boolean>;
};

const VISIBLE_TO_EVERYONE = async () => true;

/**
 * The repertoire a `repertoire` / `repertoire_move` thread belongs to: the
 * topic key up to its first `_` (the whole key when there is none). The same
 * `split_part(topic_key, '_', 1)` the `topic_posts_select` RLS policy uses,
 * so the two agree on which repertoire governs a thread.
 */
function repertoireIdOfTopicKey(topicKey: string): string {
  const idx = topicKey.indexOf('_');
  return idx === -1 ? topicKey : topicKey.slice(0, idx);
}

/**
 * Whether the page a topic thread lives on is visible to `viewerId`.
 *
 * - `repertoire` / `repertoire_move`: the repertoire's own visibility
 *   (private and followers-only repertoires hide their threads).
 * - `chunk`: the chunk's detail page exists (not deleted; drafts are public).
 * - `position_memory` / `position_puzzle`: the position's detail page exists
 *   (not deleted, and of the kind the topic type names).
 * - `announcement`: a locale variant of the slug is published (members-only
 *   ones included: a reporter is always signed in).
 * - `square` / `opening`: these threads hang off fixed catalogue entries with
 *   no visibility of their own, so they are visible to everyone.
 * - Any other topic type: not visible. A new topic type must decide here
 *   rather than be reportable by default.
 */
async function topicParentVisibleTo(
  topicType: string,
  topicKey: string,
  viewerId: string
): Promise<boolean> {
  switch (topicType) {
    case 'repertoire':
    case 'repertoire_move':
      return (await getRepertoireVisibleTo(repertoireIdOfTopicKey(topicKey), viewerId)) !== null;
    case 'chunk':
      return (await getChunkBySlug(topicKey)) !== null;
    case 'position_memory':
    case 'position_puzzle': {
      const kind = getPositionKindForTopicType(topicType);
      if (!kind) return false;
      return (await getPositionById({ id: topicKey, type: kind })) !== null;
    }
    case 'announcement':
      return isAnnouncementThreadVisibleTo(topicKey, viewerId);
    case 'square':
    case 'opening':
      return true;
    default:
      return false;
  }
}

/**
 * A post's attachments in a fixed order (by kind, then by creation), so the
 * same attachments always produce the same snapshot and hash.
 */
async function readPostAttachments(postId: string): Promise<ReportSnapshotAttachment[]> {
  const [images, pgns, embeds, fens, videos] = await Promise.all([
    db
      .select({ storagePath: postImageAttachments.storagePath })
      .from(postImageAttachments)
      .where(eq(postImageAttachments.postId, postId))
      .orderBy(asc(postImageAttachments.createdAt), asc(postImageAttachments.id)),
    db
      .select({ pgn: postGamePgnAttachments.pgn })
      .from(postGamePgnAttachments)
      .where(eq(postGamePgnAttachments.postId, postId))
      .orderBy(asc(postGamePgnAttachments.createdAt), asc(postGamePgnAttachments.id)),
    db
      .select({
        embedProvider: postGameEmbedAttachments.embedProvider,
        embedId: postGameEmbedAttachments.embedId,
        sourceUrl: postGameEmbedAttachments.sourceUrl,
      })
      .from(postGameEmbedAttachments)
      .where(eq(postGameEmbedAttachments.postId, postId))
      .orderBy(asc(postGameEmbedAttachments.createdAt), asc(postGameEmbedAttachments.id)),
    db
      .select({ fen: postFenAttachments.fen })
      .from(postFenAttachments)
      .where(eq(postFenAttachments.postId, postId))
      .orderBy(asc(postFenAttachments.createdAt), asc(postFenAttachments.id)),
    db
      .select({
        provider: postVideoAttachments.provider,
        providerVideoId: postVideoAttachments.providerVideoId,
        sourceUrl: postVideoAttachments.sourceUrl,
      })
      .from(postVideoAttachments)
      .where(eq(postVideoAttachments.postId, postId))
      .orderBy(asc(postVideoAttachments.createdAt), asc(postVideoAttachments.id)),
  ]);

  return [
    // The storage path, not a copy of the image: see `ReportSnapshotAttachment`.
    ...images.map((row) => ({ kind: 'image' as const, value: row.storagePath })),
    ...pgns.map((row) => ({ kind: 'pgn' as const, value: row.pgn })),
    ...embeds.map((row) => ({
      kind: 'game_embed' as const,
      value: row.sourceUrl ?? `${row.embedProvider}:${row.embedId}`,
    })),
    ...fens.map((row) => ({ kind: 'fen' as const, value: row.fen })),
    ...videos.map((row) => ({
      kind: 'video' as const,
      value: row.sourceUrl ?? `${row.provider}:${row.providerVideoId}`,
    })),
  ];
}

async function readTopicPost(id: string): Promise<ReadTarget | null> {
  const [post] = await db
    .select({
      userId: topicPosts.userId,
      topicType: topicPosts.topicType,
      topicKey: topicPosts.topicKey,
      content: topicPosts.content,
    })
    .from(topicPosts)
    .where(and(eq(topicPosts.id, id), isNull(topicPosts.deletedAt)))
    .limit(1);
  if (!post) return null;

  return {
    authorId: post.userId,
    snapshot: {
      title: null,
      body: post.content,
      context: { topicType: post.topicType, topicKey: post.topicKey },
      attachments: await readPostAttachments(id),
    },
    isVisibleTo: (viewerId) => topicParentVisibleTo(post.topicType, post.topicKey, viewerId),
  };
}

async function readGameComment(id: string): Promise<ReadTarget | null> {
  const [comment] = await db
    .select({
      gameId: gameComments.gameId,
      ply: gameComments.ply,
      authorId: gameComments.authorId,
      body: gameComments.body,
    })
    .from(gameComments)
    .where(and(eq(gameComments.id, id), isNull(gameComments.deletedAt)))
    .limit(1);
  if (!comment) return null;

  return {
    authorId: comment.authorId,
    snapshot: {
      title: null,
      body: comment.body,
      context: { gameId: comment.gameId, ply: comment.ply },
      attachments: [],
    },
    // Comments are shown only on the shared-game page, which serves public games only.
    isVisibleTo: async () => (await getPublicGameAuthorId(comment.gameId)) !== undefined,
  };
}

/**
 * A reported profile. The only snapshot whose `title` is the username: the
 * target is the member themselves, so the name is part of what was reported,
 * and it has to survive `target_author_id` being cleared when the account is
 * deleted. A banned member's profile is not visible (its public page is a
 * 404), but the admin reader still returns it.
 *
 * The FIDE ID is in the snapshot only when the profile has one, unlike the
 * other fields, which are there as `null`. Reports filed before it was kept
 * have no such key, and a `null` one would give every profile a new
 * {@link hashReportSnapshot}, as if each member had changed theirs since.
 */
async function readUser(id: string): Promise<ReadTarget | null> {
  const [profile] = await db
    .select({
      username: profiles.username,
      bannedAt: profiles.bannedAt,
      ...profileContentColumns(),
    })
    .from(profiles)
    .where(and(eq(profiles.id, id), isNull(profiles.deletedAt)))
    .limit(1);
  if (!profile) return null;
  const { username, bannedAt, bio, fideId, ...rest } = profile;
  const context = fideId === null ? rest : { ...rest, fideId };

  return {
    authorId: id,
    snapshot: { title: username, body: bio, context, attachments: [] },
    isVisibleTo: async () => bannedAt === null,
  };
}

async function readChunk(id: string): Promise<ReadTarget | null> {
  const [chunk] = await db
    .select({
      userId: chunks.userId,
      title: chunks.title,
      description: chunks.description,
      slug: chunks.slug,
    })
    .from(chunks)
    .where(and(eq(chunks.id, id), isNull(chunks.deletedAt)))
    .limit(1);
  if (!chunk) return null;

  return {
    authorId: chunk.userId,
    snapshot: {
      title: chunk.title,
      body: chunk.description,
      context: { slug: chunk.slug },
      attachments: [],
    },
    // The detail page shows every chunk that is not deleted, drafts included
    // (a draft invites edit requests from other members).
    isVisibleTo: VISIBLE_TO_EVERYONE,
  };
}

async function readPosition(id: string): Promise<ReadTarget | null> {
  const [position] = await db
    .select({
      userId: positions.userId,
      type: positions.type,
      title: positions.title,
      description: positions.description,
    })
    .from(positions)
    .where(and(eq(positions.id, id), isNull(positions.deletedAt)))
    .limit(1);
  if (!position) return null;

  return {
    authorId: position.userId,
    snapshot: {
      title: position.title,
      body: position.description,
      context: {},
      attachments: [],
    },
    // Only memory and puzzle positions have a detail page; the page shows any
    // of them that is not deleted.
    isVisibleTo: async () => isPositionKind(position.type),
  };
}

/**
 * A reported published game. What is reported is the text its author wrote
 * — the title and the description — so those are the snapshot's title and
 * body; the moves are what was played and are not copied. A game is visible
 * to a member exactly while the shared-game page serves it; the admin reader
 * still returns one that has since been made non-public. An account-less
 * game has no author, so there is no one to block or ban.
 */
async function readGame(id: string): Promise<ReadTarget | null> {
  const [game] = await db
    .select({ authorId: games.authorId, title: games.title, description: games.description })
    .from(games)
    .where(and(eq(games.id, id), isNull(games.deletedAt)))
    .limit(1);
  if (!game) return null;

  return {
    authorId: game.authorId,
    snapshot: {
      title: game.title,
      body: game.description,
      context: {},
      attachments: [],
    },
    isVisibleTo: async () => (await getPublicGameAuthorId(id)) !== undefined,
  };
}

/**
 * Longest stretch of a member article's body kept in its snapshot. An article
 * may hold up to 50,000 characters, every report copies its snapshot, and
 * what a moderator needs is enough of the text to judge it, not the whole of
 * it; the article itself stays readable from the admin screens while it is
 * not removed.
 */
const ARTICLE_SNAPSHOT_BODY_MAX = 5000;

/**
 * A reported member article (`origin = 'member'`). Editorial articles are not
 * reportable: they are written by the service, not posted by a member, so
 * this reader never returns one (the same id reads as `null`, like a missing
 * target).
 *
 * The snapshot is the title, the start of the plain-text body (`content`,
 * {@link ARTICLE_SNAPSHOT_BODY_MAX} characters), the slug as context so the
 * moderator can open the page, and the article's images by public URL in a
 * fixed order. A member may see it exactly while the public detail page
 * serves it (`publiclyVisibleArticle()`); that page is static and the same
 * for every viewer, so there is no per-viewer rule beyond that.
 *
 * The admin reader also returns one the author has since unpublished, as it
 * does for a game made non-public, so it can still be taken down. One an
 * admin already removed (status `'removed'`) counts as gone, as a
 * soft-deleted row does for every other target: the queue shows it as no
 * longer there and offers no second removal, which
 * `removeMemberArticleByModerator` would refuse anyway.
 */
async function readArticle(id: string): Promise<ReadTarget | null> {
  const [article] = await db
    .select({
      authorId: articles.authorId,
      title: articles.title,
      content: articles.content,
      slug: articles.slug,
      isPublic: sql<boolean>`coalesce(${publiclyVisibleArticle() as SQL}, false)`,
    })
    .from(articles)
    .where(
      and(
        eq(articles.id, id),
        eq(articles.origin, 'member'),
        ne(articles.status, ARTICLE_STATUS_REMOVED)
      )
    )
    .limit(1);
  if (!article) return null;

  const images = await db
    .select({ publicUrl: articleImages.publicUrl })
    .from(articleImages)
    .where(eq(articleImages.articleId, id))
    .orderBy(asc(articleImages.createdAt), asc(articleImages.id));

  return {
    authorId: article.authorId,
    snapshot: {
      title: article.title,
      body: article.content.slice(0, ARTICLE_SNAPSHOT_BODY_MAX),
      context: { slug: article.slug },
      attachments: images.map((row) => ({ kind: 'image' as const, value: row.publicUrl })),
    },
    isVisibleTo: async () => article.isPublic === true,
  };
}

/**
 * A reported chunk edit request. The proposed title and description are the
 * snapshot's title and body; the proposer's reason, which may be what is
 * wrong with it, goes to the context with the chunk's id. The chunk's slug
 * and title are left out: its owner can change them, and the hash must change
 * only with what the proposer wrote.
 *
 * A member may see a request, resolved ones included, while the chunk's
 * suggestions page lists it: the chunk is live and still a draft. The app
 * shows a request to fewer members (the chunk's author alone), never to more.
 * The admin reader still returns one whose chunk has since been published;
 * one a moderator removed counts as gone for both.
 */
async function readChunkEditRequest(id: string): Promise<ReadTarget | null> {
  const [request] = await db
    .select({
      chunkId: chunkEditRequests.chunkId,
      proposerId: chunkEditRequests.proposerId,
      proposedTitle: chunkEditRequests.proposedTitle,
      proposedDescription: chunkEditRequests.proposedDescription,
      comment: chunkEditRequests.comment,
    })
    .from(chunkEditRequests)
    .where(
      and(
        eq(chunkEditRequests.id, id),
        ne(chunkEditRequests.status, CHUNK_EDIT_REQUEST_STATUS_REMOVED)
      )
    )
    .limit(1);
  if (!request) return null;

  return {
    authorId: request.proposerId,
    snapshot: {
      title: request.proposedTitle,
      body: request.proposedDescription,
      context: { comment: request.comment, chunkId: request.chunkId },
      attachments: [],
    },
    isVisibleTo: async () => {
      const [chunk] = await db
        .select({ id: chunks.id })
        .from(chunks)
        .where(
          and(eq(chunks.id, request.chunkId), isNull(chunks.deletedAt), eq(chunks.status, 'draft'))
        )
        .limit(1);
      return chunk !== undefined;
    },
  };
}

/**
 * A reported edit request for a problem. The proposer's comment is the
 * snapshot's body: it is the only text of theirs in the request. The proposed
 * tag ids go to the context with the problem's id, so the moderator can see
 * what the comment argues for; the problem's title is left out, since its
 * owner can change it and the hash must change only with what the proposer
 * sent.
 *
 * A member may see a request, resolved ones included, while the problem's
 * suggestions page lists it: the problem is live. The app shows a request to
 * fewer members (the problem's author and the proposer), never to more. One a
 * moderator removed counts as gone for both readers.
 */
async function readPositionEditRequest(id: string): Promise<ReadTarget | null> {
  const [request] = await db
    .select({
      positionId: positionEditRequests.positionId,
      proposerId: positionEditRequests.proposerId,
      proposedThemeIds: positionEditRequests.proposedThemeIds,
      proposedChunkIds: positionEditRequests.proposedChunkIds,
      comment: positionEditRequests.comment,
    })
    .from(positionEditRequests)
    .where(
      and(
        eq(positionEditRequests.id, id),
        ne(positionEditRequests.status, POSITION_EDIT_REQUEST_STATUS_REMOVED)
      )
    )
    .limit(1);
  if (!request) return null;

  return {
    authorId: request.proposerId,
    snapshot: {
      title: null,
      body: request.comment,
      context: {
        positionId: request.positionId,
        proposedThemeIds: request.proposedThemeIds.join(','),
        proposedChunkIds: request.proposedChunkIds.join(','),
      },
      attachments: [],
    },
    isVisibleTo: async () => {
      const [position] = await db
        .select({ id: positions.id })
        .from(positions)
        .where(
          and(
            eq(positions.id, request.positionId),
            isNull(positions.deletedAt),
            inArray(positions.type, POSITION_KINDS)
          )
        )
        .limit(1);
      return position !== undefined;
    },
  };
}

const READERS: Record<ReportTargetType, (id: string) => Promise<ReadTarget | null>> = {
  topic_post: readTopicPost,
  game_comment: readGameComment,
  user: readUser,
  chunk: readChunk,
  position: readPosition,
  game: readGame,
  article: readArticle,
  chunk_edit_request: readChunkEditRequest,
  position_edit_request: readPositionEditRequest,
};

async function readTarget(targetType: ReportTargetType, targetId: string) {
  // Every target id is a uuid; anything else would fail the cast in the query.
  if (!isValidUUID(targetId)) return null;
  return READERS[targetType](targetId.toLowerCase());
}

async function usernameOf(userId: string | null): Promise<string | null> {
  if (userId === null) return null;
  const [row] = await db
    .select({ username: profiles.username })
    .from(profiles)
    .where(and(eq(profiles.id, userId), isNull(profiles.deletedAt)))
    .limit(1);
  return row?.username ?? null;
}

async function toReportTarget(read: ReadTarget): Promise<ReportTarget> {
  return {
    authorId: read.authorId,
    authorUsername: await usernameOf(read.authorId),
    snapshot: read.snapshot,
    contentHash: hashReportSnapshot(read.snapshot),
  };
}

/**
 * JSON with every object's keys sorted, so equal snapshots serialise to the
 * same string whatever order their keys were built in. Array order is kept:
 * it is meaningful (the attachments' order is fixed by the reader).
 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * SHA-256 (hex) of the snapshot's canonical JSON. Equal content always
 * hashes the same, and any change to the body, title, attachments or profile
 * fields changes it: this is what lets a member report the same target again
 * once its author has changed it, and only then.
 */
export function hashReportSnapshot(snapshot: ReportSnapshot): string {
  return createHash('sha256').update(canonicalJson(snapshot)).digest('hex');
}

/**
 * The target as `viewerId` may report it: `null` when it does not exist, is
 * deleted, or the viewer cannot see it now (the reasons are deliberately not
 * told apart). Call it both when showing the report page and when accepting
 * the report.
 */
export async function loadReportTarget(
  targetType: ReportTargetType,
  targetId: string,
  viewerId: string
): Promise<ReportTarget | null> {
  const read = await readTarget(targetType, targetId);
  if (!read || !(await read.isVisibleTo(viewerId))) return null;
  return toReportTarget(read);
}

/**
 * Admin only. The target whoever may see it, `null` only when it does not
 * exist or is deleted. Call it only from a path that has passed
 * `requireAdmin`: it would otherwise reveal content the caller cannot see.
 */
export async function loadReportTargetForAdmin(
  targetType: ReportTargetType,
  targetId: string
): Promise<ReportTarget | null> {
  const read = await readTarget(targetType, targetId);
  if (!read) return null;
  return toReportTarget(read);
}
