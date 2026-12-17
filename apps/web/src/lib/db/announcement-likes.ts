import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';

import { announcements, db, likes, profiles } from '@/lib/db';
import type { Announcement, NewAnnouncement } from '@/lib/db';
import type { LikeActor } from '@/lib/likes/like-actor';
import { getAnonymousViewerHash } from '@/lib/likes/visitor';

import { countLiveCommentsOnSlugs, softDeleteCommentsOnSlug } from './announcement-comments';
import { publishedAnnouncement } from './announcements-visibility';
import type { LikeMeta } from './like-queries';

/** Polymorphic `likes.target_type` for an announcement. */
export const ANNOUNCEMENT_LIKE_TARGET = 'announcement';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Serialize announcement mutations, including different locale variants.
 * The table lock also conflicts with ordinary admin INSERT/UPDATE/DELETE,
 * so a variant cannot disappear or change slug between validation and insert.
 * Reads remain concurrent. This deliberately serializes writes across notices;
 * a stable parent table would allow finer locking if write volume warrants it.
 * Never acquire a row lock before this lock (lock upgrades can deadlock).
 */
async function lockAnnouncements(tx: Transaction): Promise<void> {
  await tx.execute(sql`LOCK TABLE ${announcements} IN SHARE ROW EXCLUSIVE MODE`);
}

async function getVariantIds(
  slug: string,
  connection: typeof db | Transaction = db
): Promise<string[]> {
  const rows = await connection
    .select({ id: announcements.id })
    .from(announcements)
    .where(eq(announcements.slug, slug));
  return rows.map((r) => r.id);
}

// Count a registered reader once even for legacy duplicate locale likes.
// Rows with a NULL user_id are counted one by one: those are the likes of
// purged accounts (each anonymised reaction is preserved) and the likes of
// signed-out visitors (user_id NULL, visitor_hash set). A visitor has at most
// one like per slug — `toggleAnnouncementLike` keeps it that way — so
// counting their rows individually still counts each visitor once.
const uniqueReaders = sql<number>`count(distinct coalesce(${likes.userId}, ${likes.id}))`;

function likesOn(variantIds: string[]) {
  return and(eq(likes.targetType, ANNOUNCEMENT_LIKE_TARGET), inArray(likes.targetId, variantIds));
}

async function countLikesOn(
  variantIds: string[],
  connection: typeof db | Transaction = db
): Promise<number> {
  if (variantIds.length === 0) return 0;
  const [row] = await connection
    .select({ n: uniqueReaders })
    .from(likes)
    .where(likesOn(variantIds));
  return Number(row?.n ?? 0);
}

/**
 * Count + liked-by-me for the announcement identified by `slug`, across all
 * locales.
 *
 * "Liked by me" is the member's like when `currentUserId` is given; without
 * one it is the signed-out visitor's like, matched on the hash of their
 * `bfc_visitor` cookie (`getAnonymousViewerHash`, `null` when there is no
 * cookie or a session exists); with neither it is `false`.
 *
 * @design The visitor is resolved here, at the end of the read path, so
 *   callers keep passing `currentUserId?` as before. That reads `cookies()`,
 *   which is safe only because every page rendering this count is dynamic
 *   (the detail page is `force-dynamic`) and nothing calls this inside
 *   `unstable_cache` / `use cache`. Never call it from a cache without
 *   `currentUserId`: the cookie would throw or be frozen into the cached
 *   result for every viewer. The mobile API GET for a signed-out app comes
 *   through here too; the app sends no cookie, so it reads "not liked".
 */
export async function getAnnouncementLikeMeta(
  slug: string,
  currentUserId?: string
): Promise<LikeMeta> {
  const visitorHash = currentUserId ? null : await getAnonymousViewerHash();
  const mine = currentUserId
    ? sql<boolean>`coalesce(bool_or(${likes.userId} = ${currentUserId}), false)`
    : visitorHash
      ? sql<boolean>`coalesce(bool_or(${likes.visitorHash} = ${visitorHash}), false)`
      : sql<boolean>`false`;
  const [row] = await db
    .select({ n: uniqueReaders, mine })
    .from(likes)
    .innerJoin(announcements, eq(likes.targetId, announcements.id))
    .where(and(eq(likes.targetType, ANNOUNCEMENT_LIKE_TARGET), eq(announcements.slug, slug)));
  return { likeCount: Number(row?.n ?? 0), likedByMe: row?.mine ?? false };
}

/**
 * Toggle once per serialized request, across every locale of a slug, for a
 * member or a signed-out visitor.
 *
 * @design One like per reader per slug, for visitors as for members. Inside
 *   the table lock, every like the actor has on any locale of the slug is
 *   deleted — matched on `likes.user_id` for a member, `likes.visitor_hash`
 *   for a visitor — and only when nothing was deleted is a like inserted on
 *   the displayed variant. So pressing the heart on the Japanese page undoes
 *   a like given on the English one. Announcements do not use the generic
 *   insert-first toggle (`toggleByInsert`): its unique key is per variant, so
 *   it could not see a like on another locale.
 */
export async function toggleAnnouncementLike(params: {
  actor: LikeActor;
  slug: string;
  displayedVariantId: string;
}): Promise<{ liked: boolean; likeCount: number } | { error: 'notFound' }> {
  const { actor, slug, displayedVariantId } = params;
  const byActor =
    actor.kind === 'user'
      ? eq(likes.userId, actor.userId)
      : eq(likes.visitorHash, actor.visitorHash);
  const actorColumns =
    actor.kind === 'user' ? { userId: actor.userId } : { visitorHash: actor.visitorHash };
  return db.transaction(async (tx) => {
    await lockAnnouncements(tx);
    const [displayed] = await tx
      .select()
      .from(announcements)
      .where(
        and(
          eq(announcements.id, displayedVariantId),
          eq(announcements.slug, slug),
          publishedAnnouncement()
        )
      );
    if (!displayed) return { error: 'notFound' };
    const variantIds = await getVariantIds(slug, tx);
    const removed = await tx
      .delete(likes)
      .where(and(byActor, likesOn(variantIds)))
      .returning({ id: likes.id });
    const liked = removed.length === 0;
    if (liked) {
      await tx.insert(likes).values({
        ...actorColumns,
        targetType: ANNOUNCEMENT_LIKE_TARGET,
        targetId: displayedVariantId,
      });
    }
    return { liked, likeCount: await countLikesOn(variantIds, tx) };
  });
}

/**
 * Insert a locale variant, and when it is the first variant of its slug, clear
 * whatever comment thread the slug still carries.
 *
 * A thread is keyed by the slug (`ANNOUNCEMENT_COMMENT_TOPIC`), and posting a
 * comment does not take the announcements lock: a comment whose visibility
 * check passed just before the last variant was deleted, or the slug renamed,
 * commits after that transaction's cleanup and stays live under a slug no
 * notice owns. Nobody can see it there, but the next notice created with the
 * slug would open with it. A slug with no variant has no thread worth
 * keeping, so the first variant always starts from an empty one.
 *
 * Under the announcements lock, so two first variants of one slug cannot both
 * see "no sibling" and a concurrent delete cannot interleave.
 */
export async function createAnnouncementStartingThreadEmpty(
  values: NewAnnouncement
): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    await lockAnnouncements(tx);
    const isFirstVariant = (await getVariantIds(values.slug, tx)).length === 0;
    const [inserted] = await tx
      .insert(announcements)
      .values(values)
      .returning({ id: announcements.id });
    if (isFirstVariant) {
      await softDeleteCommentsOnSlug(values.slug, tx);
    }
    return inserted;
  });
}

/**
 * A slug identifies the measured notice. Moving a translation into or out of
 * a group with reactions would silently transfer or dilute its measurement.
 * Allow editing content, but reject regrouping either measured group.
 *
 * Comments count as reactions here too: their thread is keyed by the slug
 * (`ANNOUNCEMENT_COMMENT_TOPIC`), so renaming the slug would strand them and
 * renaming into a slug with a thread would put this notice under another's
 * conversation.
 */
export async function updateAnnouncementPreservingReactions(
  id: string,
  values: Partial<Announcement>
): Promise<{ error: string } | null> {
  return db.transaction(async (tx) => {
    await lockAnnouncements(tx);
    const [current] = await tx.select().from(announcements).where(eq(announcements.id, id));
    if (!current) return { error: 'not found' };
    if (values.slug && values.slug !== current.slug) {
      const ids = [
        ...(await getVariantIds(current.slug, tx)),
        ...(await getVariantIds(values.slug, tx)),
      ];
      if ((await countLikesOn(ids, tx)) > 0) {
        return { error: 'Cannot change slug when either announcement has likes.' };
      }
      if ((await countLiveCommentsOnSlugs([current.slug, values.slug], tx)) > 0) {
        return { error: 'Cannot change slug when either announcement has comments.' };
      }
    }
    await tx.update(announcements).set(values).where(eq(announcements.id, id));
    return null;
  });
}

/**
 * Like totals per slug, for the admin listing. Slugs nobody liked are absent
 * from the map.
 */
export async function getAnnouncementLikeCountsBySlug(
  slugs: string[]
): Promise<Map<string, number>> {
  if (slugs.length === 0) return new Map();

  const rows = await db
    .select({ slug: announcements.slug, n: uniqueReaders })
    .from(likes)
    .innerJoin(announcements, eq(likes.targetId, announcements.id))
    .where(and(eq(likes.targetType, ANNOUNCEMENT_LIKE_TARGET), inArray(announcements.slug, slugs)))
    .groupBy(announcements.slug);

  return new Map(rows.map((r) => [r.slug, Number(r.n)]));
}

/** One reader in the admin "who liked this" list. */
export type AnnouncementLiker = {
  /**
   * Null when the account was purged (likes.user_id is ON DELETE SET NULL)
   * or when the like came from a signed-out visitor.
   */
  userId: string | null;
  username: string | null;
  /**
   * The like came from a signed-out visitor (`likes.visitor_hash` is set).
   * Purged accounts and visitors both have a null `userId`; without this the
   * list would show every visitor as a deleted user, and operators would
   * misread who is reacting to a notice.
   */
  isVisitor: boolean;
  /** Locale of the variant the reader liked. */
  locale: string;
  likedAt: Date;
};

/** Upper bound on the admin list; the total is reported separately. */
export const ANNOUNCEMENT_LIKERS_LIMIT = 500;

/**
 * Who liked the announcement `slug`, newest first, for the admin detail page.
 *
 * Deduplicated the same way as the counts (`uniqueReaders`): one row per
 * registered reader — their earliest like, should a legacy duplicate sit on a
 * second locale — and one row per anonymised like. So the list length matches
 * the Likes total shown in the admin listing, up to `ANNOUNCEMENT_LIKERS_LIMIT`.
 */
export async function getAnnouncementLikers(
  slug: string
): Promise<{ likers: AnnouncementLiker[]; total: number }> {
  const readerKey = sql`coalesce(${likes.userId}, ${likes.id})`;
  const firstLikes = db
    .selectDistinctOn([readerKey], {
      userId: likes.userId,
      username: profiles.username,
      isVisitor: sql<boolean>`${likes.visitorHash} IS NOT NULL`.as('is_visitor'),
      locale: announcements.locale,
      likedAt: likes.createdAt,
    })
    .from(likes)
    .innerJoin(announcements, eq(likes.targetId, announcements.id))
    .leftJoin(profiles, eq(profiles.id, likes.userId))
    .where(and(eq(likes.targetType, ANNOUNCEMENT_LIKE_TARGET), eq(announcements.slug, slug)))
    .orderBy(readerKey, likes.createdAt)
    .as('first_likes');

  const [rows, [countRow]] = await Promise.all([
    db.select().from(firstLikes).orderBy(desc(firstLikes.likedAt)).limit(ANNOUNCEMENT_LIKERS_LIMIT),
    db.select({ n: sql<number>`count(*)` }).from(firstLikes),
  ]);

  return { likers: rows, total: Number(countRow?.n ?? 0) };
}

/**
 * Keep the likes of a variant about to be deleted counted against its
 * announcement. Call it before the row is deleted.
 *
 * `likes` has no foreign key to its polymorphic target, so a like on a
 * deleted row would silently drop out of the slug's total (and linger as an
 * orphan). When another variant of the slug survives, the likes move to it —
 * except a member or a visitor who already has a like on that sibling, whose
 * duplicate is dropped so the per-slug "one like per reader" invariant holds.
 * When no variant survives the announcement is gone and its likes go with it.
 *
 * @design Visitor duplicates are excluded the same way as members'. A visitor
 *   normally has one like per slug, so this rarely matters; but if one did
 *   have a like on both variants, moving it would break `uq_like_visitor`
 *   (visitor_hash, target_type, target_id) and fail the whole admin delete.
 */
async function moveLikesOffVariantBeingDeleted(tx: Transaction, variantId: string): Promise<void> {
  const [row] = await tx
    .select({ slug: announcements.slug })
    .from(announcements)
    .where(eq(announcements.id, variantId))
    .limit(1);
  if (!row) return;

  const [sibling] = await tx
    .select({ id: announcements.id })
    .from(announcements)
    .where(and(eq(announcements.slug, row.slug), ne(announcements.id, variantId)))
    .orderBy(announcements.createdAt)
    .limit(1);

  const onDeleted = and(
    eq(likes.targetType, ANNOUNCEMENT_LIKE_TARGET),
    eq(likes.targetId, variantId)
  );

  if (sibling) {
    await tx
      .update(likes)
      .set({ targetId: sibling.id })
      .where(
        and(
          onDeleted,
          sql`(${likes.userId} IS NULL OR ${likes.userId} NOT IN (
            SELECT ${likes.userId} FROM ${likes}
            WHERE ${likes.targetType} = ${ANNOUNCEMENT_LIKE_TARGET}
              AND ${likes.targetId} = ${sibling.id}
              AND ${likes.userId} IS NOT NULL
          ))`,
          sql`(${likes.visitorHash} IS NULL OR ${likes.visitorHash} NOT IN (
            SELECT ${likes.visitorHash} FROM ${likes}
            WHERE ${likes.targetType} = ${ANNOUNCEMENT_LIKE_TARGET}
              AND ${likes.targetId} = ${sibling.id}
              AND ${likes.visitorHash} IS NOT NULL
          ))`
        )
      );
  }

  await tx.delete(likes).where(onDeleted);
}

/**
 * Move reactions and remove the variant atomically, under the toggle lock.
 *
 * The comment thread belongs to the slug, so it stays while another variant
 * survives. When the last one goes, the thread is soft-deleted with it
 * (`softDeleteCommentsOnSlug`).
 */
export async function deleteAnnouncementWithReactions(id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockAnnouncements(tx);
    const [row] = await tx
      .select({ slug: announcements.slug })
      .from(announcements)
      .where(eq(announcements.id, id))
      .limit(1);
    await moveLikesOffVariantBeingDeleted(tx, id);
    await tx.delete(announcements).where(eq(announcements.id, id));
    if (row && (await getVariantIds(row.slug, tx)).length === 0) {
      await softDeleteCommentsOnSlug(row.slug, tx);
    }
  });
}
