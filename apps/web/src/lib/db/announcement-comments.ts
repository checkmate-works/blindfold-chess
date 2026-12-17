import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { announcements, db, topicPosts } from '@/lib/db';

import { publishedAnnouncement } from './announcements-visibility';

/**
 * `topic_posts.topic_type` of a comment on an announcement.
 *
 * @design One thread per slug, shared by every locale. An announcement is
 *   stored as one row per locale (`uq_announcements_slug_locale`), but it is
 *   one notice, and `topic_posts` holds UGC that is shown whatever the
 *   reader's language. So `topic_key` is the slug, not a variant's id: a
 *   comment written under the Japanese page is read under the English one,
 *   the same way a like given on either counts once for the slug.
 *
 *   Keying by slug means the slug has to stay put while comments hang off it
 *   and a deleted notice must not hand its comments to a later one that
 *   reuses the slug. In `./announcement-likes`,
 *   `updateAnnouncementPreservingReactions` keeps the first, and
 *   `deleteAnnouncementWithReactions` with
 *   `createAnnouncementStartingThreadEmpty` keep the second: the delete
 *   clears the thread, and the create clears it again for the comment that
 *   was being posted while the delete ran.
 */
export const ANNOUNCEMENT_COMMENT_TOPIC = 'announcement';

type Connection = Pick<typeof db, 'select' | 'update'>;

/**
 * Whether `viewerId` (null when signed out) may read and act on the comment
 * thread of the announcement `slug`: some locale variant is published, and,
 * when signed out, at least one published variant is public.
 *
 * Mirrors the detail page, which renders a members-only body (and so the
 * thread under it) to signed-in readers only. Visibility is per variant, so a
 * slug published publicly in one locale and members-only in another is
 * readable signed out — the thread is the same either way, and the public
 * variant already shows it.
 */
export async function isAnnouncementThreadVisibleTo(
  slug: string,
  viewerId: string | null
): Promise<boolean> {
  const audience = viewerId ? undefined : eq(announcements.visibility, 'public');
  const [row] = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(and(eq(announcements.slug, slug), publishedAnnouncement(), audience))
    .limit(1);
  return row !== undefined;
}

/** Live (not soft-deleted) comments and replies on any of `slugs`. */
export async function countLiveCommentsOnSlugs(
  slugs: string[],
  connection: Connection = db
): Promise<number> {
  if (slugs.length === 0) return 0;
  const [row] = await connection
    .select({ n: sql<number>`count(*)` })
    .from(topicPosts)
    .where(
      and(
        eq(topicPosts.topicType, ANNOUNCEMENT_COMMENT_TOPIC),
        inArray(topicPosts.topicKey, slugs),
        isNull(topicPosts.deletedAt)
      )
    );
  return Number(row?.n ?? 0);
}

/**
 * Soft-delete every comment on `slug`, for when its last locale variant is
 * deleted. A soft delete rather than a hard one, like any other removed
 * comment: reports and moderation records keep pointing at a row, and the
 * daily image reaper removes the attachments' bytes after its retention
 * window. Without it a new announcement that reuses the slug would inherit
 * the old notice's thread.
 */
export async function softDeleteCommentsOnSlug(
  slug: string,
  connection: Connection = db
): Promise<void> {
  await connection
    .update(topicPosts)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(topicPosts.topicType, ANNOUNCEMENT_COMMENT_TOPIC),
        eq(topicPosts.topicKey, slug),
        isNull(topicPosts.deletedAt)
      )
    );
}
