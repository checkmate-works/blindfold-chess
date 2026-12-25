/**
 * Flagged Content Queue (検出コンテンツの審査キュー) — reads what the
 * automated checks have flagged and nobody has decided about yet, for
 * `/admin/flagged-content`.
 *
 * @design The queue is derived, not stored
 * A verdict lives on the content's own row together with what it was made
 * for: the hash of the judged text, or the URL of the judged avatar. An edit
 * therefore returns the row to "unchecked" on its own. The queue is the rows
 * that are `flagged` *now*, with a verdict bound to their current content,
 * queried each time it is shown. With no table of its own there is nothing to
 * keep in step: an item leaves when it is edited, removed or allowed, whoever
 * did it and through whichever screen.
 *
 * @design Not merged into the report queue
 * Filing each flagged item as a system report in `content_reports` was
 * considered and rejected. A report keeps a snapshot of the content, counts
 * towards the 24-hour review promise and towards its reporter's record; the
 * classifier's false positives would be mixed into all three, every edit and
 * re-check would need code that closes the matching report, and one more copy
 * of what members wrote would be stored.
 */
import { asc, count, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import 'server-only';

import { db, profiles } from '@/lib/db';

import { FLAGGED_CONTENT_KINDS, type FlaggedContentKind } from './kinds';
import { flaggedContentSource } from './sources';

export type FlaggedContentItem = {
  kind: FlaggedContentKind;
  /** `profiles.id` for an avatar or a bio, otherwise the id in the kind's own table. */
  id: string;
  authorId: string | null;
  authorUsername: string | null;
  authorBanned: boolean;
  /**
   * The judged text as a moderator reads it: a game's or a chunk's title and
   * description, a line each; an edit request's fields, each named on its
   * own line; a member article's title and whole body (up to 50,000
   * characters). `null` for an avatar.
   */
  text: string | null;
  /** The current avatar's URL; `null` for every other kind. */
  imageUrl: string | null;
  /**
   * What the check flagged it for: text check categories, or image labels for
   * an avatar. `null` when the verdict is older than the storing of reasons;
   * the screen shows "Not recorded". Those rows were deliberately not judged
   * again to fill the reason in: that would notify the moderators a second
   * time and spend the checks' budget, and the content itself, which is what
   * a decision needs, is shown anyway.
   */
  reasons: string[] | null;
  /**
   * What the verdict is bound to: the judged text's hash, or the judged
   * avatar's URL. Allow sends it back, so that it can only clear the verdict
   * the moderator was looking at.
   */
  version: string;
  createdAt: Date;
};

/** How many items of each kind are flagged now. */
export async function countFlaggedContent(): Promise<Record<FlaggedContentKind, number>> {
  const counts = await Promise.all(FLAGGED_CONTENT_KINDS.map(countOfKind));
  return Object.fromEntries(
    FLAGGED_CONTENT_KINDS.map((kind, index) => [kind, counts[index]])
  ) as Record<FlaggedContentKind, number>;
}

/** One page of what is flagged now, most recently created first. */
export async function listFlaggedContent(params: {
  kind: FlaggedContentKind;
  page: number;
  pageSize: number;
}): Promise<{ rows: FlaggedContentItem[]; totalCount: number }> {
  const { kind, pageSize } = params;
  const page = Math.max(1, Math.floor(params.page));
  const source = flaggedContentSource(kind);
  // Aliased because an avatar's and a bio's own table is `profiles` too.
  const author = alias(profiles, 'author');

  const [rows, totalCount] = await Promise.all([
    db
      .select({
        id: source.id,
        authorId: source.authorId,
        authorUsername: author.username,
        authorBanned: sql<boolean>`${author.bannedAt} is not null`,
        text: source.text,
        imageUrl: source.imageUrl,
        reasons: source.reasons,
        version: source.version,
        createdAt: source.createdAt,
      })
      .from(source.table)
      .leftJoin(author, eq(author.id, source.authorId))
      .where(source.isFlagged)
      .orderBy(desc(source.createdAt), asc(source.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    countOfKind(kind),
  ]);

  return { rows: rows.map((row) => ({ kind, ...row })), totalCount };
}

async function countOfKind(kind: FlaggedContentKind): Promise<number> {
  const source = flaggedContentSource(kind);
  const [row] = await db.select({ count: count() }).from(source.table).where(source.isFlagged);
  return row?.count ?? 0;
}
