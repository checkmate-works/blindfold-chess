import type {
  MobileLeaderboardPlayer,
  MobileNotification,
  MobileNotificationGroup,
  MobileNotificationPage,
} from '@blindfold-chess/features/mobile-api';
import { MOBILE_NOTIFICATION_GROUPS } from '@blindfold-chess/features/mobile-api';
import {
  type SQL,
  and,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import 'server-only';

import { announcements, db, notifications, profiles } from '@/lib/db';
import { ANNOUNCEMENT_COMMENT_TOPIC } from '@/lib/db/announcement-comments';
import { publiclyVisibleAnnouncement } from '@/lib/db/announcements-visibility';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import { MEMBER_JOINED_LIKE_TARGET } from '@/lib/feed-items/member-joined';
import { RANK_UPDATE_LIKE_TARGET } from '@/lib/feed-items/rank-update';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { resolvePagination } from '@/lib/pagination';
import { CHALLENGE_MENU_TYPES } from '@/lib/practice/registry';

import { getMobileAnnouncementTitles } from './announcements';

/**
 * In-app notifications (サイト内通知) as the app sees them.
 *
 * @description
 * The app lists an allow-list of what the web's notification page lists, in
 * two groups the app asks for by name (`?kinds=`, `MOBILE_NOTIFICATION_GROUPS`);
 * a request that names none gets `announcement` alone, which is all an app
 * from before member notifications can draw. A type added to the web later
 * stays off the app until it is added here.
 *
 * - **`announcement`**: an announcement an admin published with "send
 *   notification" on, shown only while it is still public and published: a
 *   members-only announcement has no page in the app, and one unpublished or
 *   deleted since would open onto "not found".
 * - **`member`**: what another member did to the player, and only what the
 *   app can open: a follow and a like on the player's arrival card (both open
 *   the actor's profile), a like on their leaderboard rank-update card (opens
 *   the board), a like on or a reply to their comment under a public
 *   announcement (opens the announcement). A like on a post, a game or a
 *   problem, a fork, an edit request and the rest lead to pages the app does
 *   not have.
 *
 * A member notification shows its actor the way a leaderboard row shows a
 * player, under the same three conditions App Store Guideline 1.2 asks of
 * every place the app shows another member: the actor can be named (a public
 * profile with a username, and no suspension, so a ban takes them out of
 * every player's bell at once), is not in a block relationship with the
 * viewer either way, and is drawn with an avatar only once its check passed.
 * The row's avatar opens the actor's profile, where Report and Block are. A
 * row failing any condition is not sent rather than sent anonymous.
 *
 * `rank_grant` is left out because the app already announces a new rank with
 * its own rank-up sheet, and `achievement_granted` and the AI-review results
 * lead to pages the app does not have.
 *
 * The same predicate ({@link appNotifications}) chooses what is listed,
 * counted and marked read: counting a row the app cannot show would hold the
 * bell's dot lit with nothing to clear it, and marking one read would clear
 * on the web what the player has yet to see there.
 */

const PAGE_SIZE = 20;

/**
 * The groups `param` (the `?kinds=` value) names, or `announcement` alone
 * when it names none the server knows.
 */
export function parseNotificationGroups(param: string | null): MobileNotificationGroup[] {
  const named = new Set((param ?? '').split(',').map((part) => part.trim()));
  const groups = MOBILE_NOTIFICATION_GROUPS.filter((group) => named.has(group));
  return groups.length > 0 ? groups : ['announcement'];
}

/** The `metadata` field `key` as text (`NULL` when absent). */
function metadataText(key: string): SQL<string | null> {
  return sql<string | null>`${notifications.metadata} ->> ${key}`;
}

/** There is a public, published announcement for which `condition` holds. */
function publicAnnouncementWhere(condition: SQL): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(announcements)
      .where(and(condition, publiclyVisibleAnnouncement()))
  );
}

function announcementKind(): SQL {
  return and(
    eq(notifications.type, 'announcement'),
    publicAnnouncementWhere(eq(announcements.id, notifications.targetId))
  ) as SQL;
}

/** A like on, or a reply to, the player's comment under a public announcement. */
function commentKind(): SQL {
  return and(
    inArray(notifications.type, ['like', 'reply']),
    eq(notifications.targetType, 'topic_post'),
    eq(metadataText('topicType'), ANNOUNCEMENT_COMMENT_TOPIC),
    publicAnnouncementWhere(eq(announcements.slug, metadataText('topicKey')))
  ) as SQL;
}

function memberKinds(blockedIds: readonly string[]): SQL {
  return and(
    // The actor's profile is joined through `presentableProfileJoinOn`, so a
    // private or deleted actor has no username here.
    isNotNull(profiles.username),
    isNull(profiles.bannedAt),
    blockedIds.length > 0 ? notInArray(notifications.actorId, [...blockedIds]) : undefined,
    or(
      eq(notifications.type, 'follow'),
      and(eq(notifications.type, 'like'), eq(notifications.targetType, MEMBER_JOINED_LIKE_TARGET)),
      and(
        eq(notifications.type, 'like'),
        eq(notifications.targetType, RANK_UPDATE_LIKE_TARGET),
        inArray(metadataText('menuType'), [...CHALLENGE_MENU_TYPES]),
        isNotNull(metadataText('leaderboardKey'))
      ),
      commentKind()
    )
  ) as SQL;
}

/**
 * The rows of `userId` the app shows for `groups`. The query must join the
 * actor's profile with `presentableProfileJoinOn(notifications.actorId)`.
 */
function appNotifications(
  userId: string,
  groups: readonly MobileNotificationGroup[],
  blockedIds: readonly string[],
  ...conditions: SQL[]
): SQL | undefined {
  return and(
    eq(notifications.userId, userId),
    or(
      groups.includes('announcement') ? announcementKind() : undefined,
      groups.includes('member') ? memberKinds(blockedIds) : undefined
    ),
    ...conditions
  );
}

/** The viewer's blocks, read only when a member group is asked for. */
function readBlockedIds(
  userId: string,
  groups: readonly MobileNotificationGroup[]
): Promise<string[]> {
  return groups.includes('member') ? getBlockedUserIds(userId) : Promise.resolve([]);
}

async function countAppNotifications(where: SQL | undefined): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(notifications)
    .leftJoin(profiles, presentableProfileJoinOn(notifications.actorId))
    .where(where);
  return row?.count ?? 0;
}

/** How many of the app's notifications in `groups` `userId` has not read. */
export async function getMobileUnreadNotificationCount(
  userId: string,
  groups: readonly MobileNotificationGroup[] = ['announcement']
): Promise<number> {
  const blockedIds = await readBlockedIds(userId, groups);
  return countAppNotifications(
    appNotifications(userId, groups, blockedIds, eq(notifications.isRead, false))
  );
}

/** One notification row as the list query reads it. */
export type MobileNotificationRow = {
  id: string;
  type: string;
  targetType: string | null;
  metadata: unknown;
  createdAt: Date;
  isRead: boolean;
  /** The slug of an `announcement` row's announcement. */
  announcementSlug: string | null;
  /** That announcement's title as it was sent, the fallback for its locale's. */
  announcementTitle: string | null;
  actorId: string | null;
  actorUsername: string | null;
  actorDisplayName: string | null;
  actorAvatarUrl: string | null;
};

function readString(metadata: unknown, key: string): string | null {
  if (typeof metadata !== 'object' || metadata === null) return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

/**
 * The slug of the announcement `row` opens, before its title is looked up:
 * the notified announcement's, or the one a comment row's comment is under.
 */
export function announcementSlugOf(row: MobileNotificationRow): string | null {
  if (row.type === 'announcement') return row.announcementSlug;
  if (row.targetType === 'topic_post') return readString(row.metadata, 'topicKey');
  return null;
}

/**
 * `row` as the app is sent it, built field by field so that no column the
 * row carries beyond its kind's reaches the wire; `undefined` for a row the
 * query should not have let through (a defence, not a rule: the rules are
 * {@link appNotifications}). `titles` maps a slug to its title in the
 * reader's locale.
 */
export function toMobileNotification(
  row: MobileNotificationRow,
  titles: ReadonlyMap<string, string>
): MobileNotification | undefined {
  const base = { id: row.id, createdAt: row.createdAt.toISOString(), read: row.isRead };
  if (row.type === 'announcement') {
    const slug = row.announcementSlug;
    const title = slug === null ? undefined : (titles.get(slug) ?? row.announcementTitle);
    if (slug === null || !title) return undefined;
    return { ...base, kind: 'announcement', slug, title };
  }
  if (row.actorId === null || row.actorUsername === null) return undefined;
  const actor: MobileLeaderboardPlayer = {
    userId: row.actorId,
    username: row.actorUsername,
    displayName: row.actorDisplayName,
    avatarUrl: row.actorAvatarUrl,
  };
  if (row.type === 'follow') return { ...base, kind: 'follow', actor };
  if (row.type === 'like' && row.targetType === MEMBER_JOINED_LIKE_TARGET) {
    return { ...base, kind: 'joinLike', actor };
  }
  if (row.type === 'like' && row.targetType === RANK_UPDATE_LIKE_TARGET) {
    const menuType = readString(row.metadata, 'menuType');
    const leaderboardKey = readString(row.metadata, 'leaderboardKey');
    if (menuType === null || leaderboardKey === null) return undefined;
    return { ...base, kind: 'rankUpdateLike', actor, module: menuType, leaderboardKey };
  }
  if ((row.type === 'like' || row.type === 'reply') && row.targetType === 'topic_post') {
    const slug = announcementSlugOf(row);
    const title = slug === null ? undefined : titles.get(slug);
    if (slug === null || !title) return undefined;
    return {
      ...base,
      kind: row.type === 'like' ? 'commentLike' : 'commentReply',
      actor,
      slug,
      title,
    };
  }
  return undefined;
}

/**
 * One page of the app's notifications in `groups`, newest first, each
 * announcement titled in `locale` where it has that translation (the
 * announcement list's rule), else with the title it was sent under.
 *
 * A failed read of the viewer's blocks is thrown, not degraded, as on the
 * leaderboard: an answer that could not apply them would name a member the
 * viewer blocked.
 */
export async function listMobileNotifications(
  userId: string,
  locale: string,
  page: number,
  groups: readonly MobileNotificationGroup[] = ['announcement']
): Promise<MobileNotificationPage> {
  const blockedIds = await readBlockedIds(userId, groups);
  const where = appNotifications(userId, groups, blockedIds);
  const [total, unreadCount] = await Promise.all([
    countAppNotifications(where),
    countAppNotifications(
      appNotifications(userId, groups, blockedIds, eq(notifications.isRead, false))
    ),
  ]);
  const { currentPage, totalPages, offset } = resolvePagination(page, total, PAGE_SIZE);
  const rows: MobileNotificationRow[] = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      targetType: notifications.targetType,
      metadata: notifications.metadata,
      createdAt: notifications.createdAt,
      isRead: notifications.isRead,
      announcementSlug: sql<
        string | null
      >`case when ${notifications.type} = 'announcement' then (select a.slug from announcements a where a.id = ${notifications.targetId}) end`,
      announcementTitle: sql<
        string | null
      >`case when ${notifications.type} = 'announcement' then (select a.title from announcements a where a.id = ${notifications.targetId}) end`,
      actorId: profiles.id,
      actorUsername: profiles.username,
      actorDisplayName: profiles.displayName,
      actorAvatarUrl: checkedAvatarUrlOrNull(),
    })
    .from(notifications)
    .leftJoin(profiles, presentableProfileJoinOn(notifications.actorId))
    .where(where)
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  const slugs = [
    ...new Set(rows.map(announcementSlugOf).filter((slug): slug is string => slug !== null)),
  ];
  const titles = await getMobileAnnouncementTitles(slugs, locale);
  const items = rows.flatMap((row) => toMobileNotification(row, titles) ?? []);
  return { items, page: currentPage, totalPages: Math.max(1, totalPages), unreadCount };
}

/** What a mark-read request names. */
export type MobileNotificationReadTarget = { slug: string } | { id: string } | 'all';

/**
 * Marks read `userId`'s notifications named by `which`, among the ones the
 * app shows for `groups`:
 *
 * - `{ slug }`: the notifications of the announcement `slug` (any of its
 *   locale variants). The app sends it when the announcement is opened,
 *   from a notification or from the announcement list alike, so a notice
 *   already read through home does not wait in the bell.
 * - `{ id }`: the one notification, which the app sends when a member
 *   notification is opened.
 * - `'all'`: every notification the app shows for `groups`.
 */
export async function markMobileNotificationsRead(
  userId: string,
  which: MobileNotificationReadTarget,
  groups: readonly MobileNotificationGroup[] = ['announcement']
): Promise<void> {
  const blockedIds = await readBlockedIds(userId, groups);
  const named =
    which === 'all'
      ? undefined
      : 'id' in which
        ? eq(notifications.id, which.id)
        : and(
            eq(notifications.type, 'announcement'),
            inArray(
              notifications.targetId,
              db
                .select({ id: announcements.id })
                .from(announcements)
                .where(eq(announcements.slug, which.slug))
            )
          );
  // UPDATE cannot join, so the shown rows are chosen by id in a subquery
  // that joins the actor's profile the way the list does.
  const shown = db
    .select({ id: notifications.id })
    .from(notifications)
    .leftJoin(profiles, presentableProfileJoinOn(notifications.actorId))
    .where(
      appNotifications(
        userId,
        groups,
        blockedIds,
        eq(notifications.isRead, false),
        ...(named ? [named] : [])
      )
    );
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.userId, userId), inArray(notifications.id, shown)));
}
