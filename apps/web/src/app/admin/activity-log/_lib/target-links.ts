import { and, eq, inArray, isNull } from 'drizzle-orm';

import {
  articles,
  chunkEditRequests,
  chunks,
  db,
  gameComments,
  games,
  positionContentRevisions,
  positionEditRequests,
  positions,
  profiles,
  repertoires,
  topicPosts,
} from '@/lib/db';
import { publiclyVisibleArticle } from '@/lib/db/articles-visibility';
import { isLiveProfile } from '@/lib/db/profile-select';
import type { UserActivityLog } from '@/lib/db/schema';
import { isPositionKind } from '@/lib/positions/kind';
import { getPositionDetailPathForStoredType, getPositionHistoryPath } from '@/lib/positions/routes';

import { buildTopicPostHref } from '@/app/[locale]/(public)/topics/_lib/topic-paths';

export type ActivityTargetLink = {
  /** Public path without the locale segment, ready for `AdminExternalLink`. */
  path: string;
  /**
   * The target's own name. `null` for the kinds that have none — a post and a
   * game comment are a body of text, not a titled entity — leaving the caller
   * to label the link with the id.
   */
  label: string | null;
};

/**
 * Resolved links for one page of activity rows, keyed by
 * {@link activityTargetKey}. A target absent from the map has no public page:
 * its row was deleted, or its `target_type` is one this module does not route
 * (`user`, which links to the admin detail page instead, or a type added by a
 * newer deploy).
 */
export type ActivityTargetLinkMap = ReadonlyMap<string, ActivityTargetLink>;

/**
 * `user_activity_log.target_id` is a bare uuid whose meaning depends on
 * `target_type`, so the type has to be part of the key.
 */
export function activityTargetKey(targetType: string, targetId: string): string {
  return `${targetType}:${targetId}`;
}

function collectLinks<Row extends { id: string }>(
  rows: Row[],
  toLink: (row: Row) => ActivityTargetLink | null
): Map<string, ActivityTargetLink> {
  const links = new Map<string, ActivityTargetLink>();
  for (const row of rows) {
    const link = toLink(row);
    if (link) links.set(row.id, link);
  }
  return links;
}

/**
 * One batched lookup per UGC kind an activity row can target, each keyed by the
 * `target_type` the writers store.
 *
 * Every one of these tables soft-deletes, and every resolver filters the
 * soft-deleted rows out rather than linking them: the row is only reachable
 * from the admin side, so a link would land the reader on a 404. Dropping it
 * from the map degrades the cell to the plain id it shows today, which is both
 * honest about the target being gone and still enough to look the row up.
 */
const TARGET_RESOLVERS: Record<
  string,
  (ids: string[]) => Promise<Map<string, ActivityTargetLink>>
> = {
  position: async (ids) => {
    const rows = await db
      .select({ id: positions.id, type: positions.type, title: positions.title })
      .from(positions)
      .where(and(inArray(positions.id, ids), isNull(positions.deletedAt)));
    return collectLinks(rows, (row) => {
      // `sequence` positions are stored but have no detail page.
      const path = getPositionDetailPathForStoredType(row.type, row.id);
      return path ? { path, label: row.title } : null;
    });
  },

  topic_post: async (ids) => {
    const rows = await db
      .select({ id: topicPosts.id, topicType: topicPosts.topicType, topicKey: topicPosts.topicKey })
      .from(topicPosts)
      .where(and(inArray(topicPosts.id, ids), isNull(topicPosts.deletedAt)));
    return collectLinks(rows, (row) => ({
      path: buildTopicPostHref(row.topicType, row.topicKey, row.id),
      label: null,
    }));
  },

  chunk: async (ids) => {
    const rows = await db
      .select({ id: chunks.id, slug: chunks.slug, title: chunks.title })
      .from(chunks)
      .where(and(inArray(chunks.id, ids), isNull(chunks.deletedAt)));
    // `/chunks/[slug]` is keyed by slug, so the id in the log would 404.
    return collectLinks(rows, (row) => ({ path: `/chunks/${row.slug}`, label: row.title }));
  },

  game: async (ids) => {
    const rows = await db
      .select({ id: games.id, title: games.title })
      .from(games)
      .where(and(inArray(games.id, ids), isNull(games.deletedAt)));
    return collectLinks(rows, (row) => ({
      path: `/games/shared/${row.id}`,
      label: row.title,
    }));
  },

  game_comment: async (ids) => {
    const rows = await db
      .select({ id: gameComments.id, gameId: gameComments.gameId })
      .from(gameComments)
      .where(and(inArray(gameComments.id, ids), isNull(gameComments.deletedAt)));
    // Comment threads are per-move: the detail page opens the commented move
    // and scrolls to it when `?comment=` names one.
    return collectLinks(rows, (row) => ({
      path: `/games/shared/${row.gameId}?comment=${row.id}`,
      label: null,
    }));
  },

  repertoire: async (ids) => {
    const rows = await db
      .select({ id: repertoires.id, name: repertoires.name })
      .from(repertoires)
      .where(and(inArray(repertoires.id, ids), isNull(repertoires.deletedAt)));
    return collectLinks(rows, (row) => ({ path: `/repertoires/${row.id}`, label: row.name }));
  },
};

/**
 * The resolvers {@link resolveTargetLinks} uses: every UGC kind above plus
 * `user`, which links to the public profile, and the three kinds only the
 * moderation queues target: an `article`, a `chunk_edit_request`, a
 * `problem_revision` and a `position_edit_request`. The activity log writes none of them as a target, so
 * they are kept out of
 * {@link TARGET_RESOLVERS} like `user`.
 *
 * `user` is kept out of {@link TARGET_RESOLVERS} because the activity log
 * links a user target to the admin detail page (`ActivityLogRow`), so a
 * profile lookup there would be a query whose result is never read. A banned
 * member's public profile is a 404, so banned profiles are dropped the same
 * way soft-deleted rows are.
 */
const TARGET_RESOLVERS_WITH_USERS: typeof TARGET_RESOLVERS = {
  ...TARGET_RESOLVERS,
  user: async (ids) => {
    const rows = await db
      .select({ id: profiles.id, username: profiles.username })
      .from(profiles)
      .where(and(inArray(profiles.id, ids), isLiveProfile()));
    return collectLinks(rows, (row) => ({ path: `/u/${row.username}`, label: row.username }));
  },

  // An article that is not published now (a draft, or one taken down) has no
  // public page. The page is keyed by slug and picks the locale itself.
  article: async (ids) => {
    const rows = await db
      .select({ id: articles.id, slug: articles.slug, title: articles.title })
      .from(articles)
      .where(and(inArray(articles.id, ids), publiclyVisibleArticle()));
    return collectLinks(rows, (row) => ({ path: `/articles/${row.slug}`, label: row.title }));
  },

  // An edit request has no page of its own: it is read in the list of
  // submitted suggestions on its chunk's page, which exists only while the
  // chunk is a live draft.
  chunk_edit_request: async (ids) => {
    const rows = await db
      .select({ id: chunkEditRequests.id, slug: chunks.slug, title: chunks.title })
      .from(chunkEditRequests)
      .innerJoin(chunks, eq(chunks.id, chunkEditRequests.chunkId))
      .where(
        and(
          inArray(chunkEditRequests.id, ids),
          isNull(chunks.deletedAt),
          eq(chunks.status, 'draft')
        )
      );
    return collectLinks(rows, (row) => ({ path: `/chunks/${row.slug}`, label: row.title }));
  },

  // One edit of a problem has no page of its own: it is read in the problem's
  // edit history, which exists as long as the problem's page does.
  problem_revision: async (ids) => {
    const rows = await db
      .select({
        id: positionContentRevisions.id,
        positionId: positions.id,
        type: positions.type,
        title: positions.title,
      })
      .from(positionContentRevisions)
      .innerJoin(positions, eq(positions.id, positionContentRevisions.positionId))
      .where(and(inArray(positionContentRevisions.id, ids), isNull(positions.deletedAt)));
    return collectLinks(rows, (row) =>
      isPositionKind(row.type)
        ? { path: getPositionHistoryPath(row.type, row.positionId), label: row.title }
        : null
    );
  },

  // An edit request for a problem is read in the list on the problem's
  // suggestions page, which exists as long as the problem's page does.
  position_edit_request: async (ids) => {
    const rows = await db
      .select({
        id: positionEditRequests.id,
        positionId: positions.id,
        type: positions.type,
        title: positions.title,
      })
      .from(positionEditRequests)
      .innerJoin(positions, eq(positions.id, positionEditRequests.positionId))
      .where(and(inArray(positionEditRequests.id, ids), isNull(positions.deletedAt)));
    return collectLinks(rows, (row) => {
      const detailPath = getPositionDetailPathForStoredType(row.type, row.positionId);
      return detailPath ? { path: `${detailPath}/suggestions`, label: row.title } : null;
    });
  },
};

/** A polymorphic `target_type` + `target_id` reference, as several admin tables store it. */
export type TargetRef = { targetType: string | null; targetId: string | null };

async function resolveLinks(
  resolvers: typeof TARGET_RESOLVERS,
  targets: readonly TargetRef[]
): Promise<ActivityTargetLinkMap> {
  const idsByType = new Map<string, Set<string>>();
  for (const { targetType, targetId } of targets) {
    if (!targetType || !targetId) continue;
    if (!(targetType in resolvers)) continue;
    const ids = idsByType.get(targetType) ?? new Set<string>();
    ids.add(targetId);
    idsByType.set(targetType, ids);
  }

  const resolved = await Promise.all(
    [...idsByType].map(async ([targetType, ids]) => {
      const links = await resolvers[targetType]([...ids]);
      return [targetType, links] as const;
    })
  );

  const linksByKey = new Map<string, ActivityTargetLink>();
  for (const [targetType, links] of resolved) {
    for (const [targetId, link] of links) {
      linksByKey.set(activityTargetKey(targetType, targetId), link);
    }
  }
  return linksByKey;
}

/**
 * Resolve every activity row on the page to the public page its target is read
 * on, in one query per target kind — the same batching the page already does
 * for actor profiles, so the row component stays synchronous.
 */
export async function resolveActivityTargetLinks(
  logs: readonly UserActivityLog[]
): Promise<ActivityTargetLinkMap> {
  return resolveLinks(TARGET_RESOLVERS, logs);
}

/**
 * The public page of each `{ targetType, targetId }`, keyed by
 * {@link activityTargetKey}, for admin surfaces other than the activity log
 * (the report queue). Unlike {@link resolveActivityTargetLinks} it also
 * resolves `user` targets, to `/u/{username}`. A target missing from the map
 * has no public page: deleted, banned, or of a kind with no route.
 */
export async function resolveTargetLinks(
  targets: readonly TargetRef[]
): Promise<ActivityTargetLinkMap> {
  return resolveLinks(TARGET_RESOLVERS_WITH_USERS, targets);
}
