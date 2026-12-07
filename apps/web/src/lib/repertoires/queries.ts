import { cache } from 'react';

import { unstable_cache } from 'next/cache';

import { STARTING_FEN, withSideToMove } from '@blindfold-chess/features/chess-core/fen';
import { sideToPieceColor } from '@blindfold-chess/types';
import type { Side } from '@blindfold-chess/types';
import { and, asc, count, desc, eq, inArray, isNull, ne } from 'drizzle-orm';

import { REPERTOIRE_CATALOG_CACHE_TAG } from '@/lib/cache-tags';
import type { Repertoire, RepertoireLine } from '@/lib/db';
import {
  AUTHOR_PROFILE_COLUMNS,
  chessOpenings,
  db,
  likes,
  presentableProfileJoinOn,
  profiles,
  repertoireChapters,
  repertoireOpenings,
  repertoires,
} from '@/lib/db';
import { repertoireLines } from '@/lib/db';
import { countRows, runPaginatedSelect } from '@/lib/db/list-query';
import { publicRepertoiresOnly } from '@/lib/db/repertoire-visibility';
import { excludeBlockedAuthors } from '@/lib/moderation/block';
import { guardOwnership } from '@/lib/ownership-guard';
import { isFollowing } from '@/lib/social/follows';
import type { AuthorProfile } from '@/lib/users/author-profile';
import { isValidUUID } from '@/lib/validations/uuid';

/**
 * The repertoire-wide display order of lines: chapter by chapter, then within
 * each chapter. `repertoire_lines.seq` is scoped to the chapter (see its
 * schema TSDoc), so ordering by it alone would interleave chapters.
 *
 * Requires a LEFT JOIN onto `repertoire_chapters`. Unfiled lines join to NULL
 * and land last for free — Postgres sorts NULLS LAST under ASC, which is
 * exactly where the unfiled bucket belongs.
 */
export const linesInDisplayOrder = [asc(repertoireChapters.seq), asc(repertoireLines.seq)] as const;

export type RepertoireWithProfile = {
  repertoire: Repertoire;
  profile: AuthorProfile | null;
  /**
   * FEN to render as the card thumbnail: the (primary) linked opening's
   * characteristic position when one is linked, else the repertoire's own
   * starting position, else the standard start. Its side-to-move field is
   * normalised to the repertoire's side so the thumbnail is oriented from the
   * player's perspective (BoardThumbnail auto-flips on side-to-move and exposes
   * no orientation prop).
   */
  thumbnailFen: string;
};

/**
 * Force a FEN's side-to-move field to the repertoire's side. The thumbnail is a
 * static board, so this only affects orientation (BoardThumbnail flips when
 * black is to move), never the rendered pieces.
 */
function orientFenForSide(fen: string, side: Side): string {
  return withSideToMove(fen, sideToPieceColor(side));
}

/**
 * Map each repertoire id to a representative thumbnail FEN. Prefers the linked
 * opening's `chess_openings.fen` (a recognisable tabiya — cheap PK-join, no PGN
 * parsing); when several openings are linked, the lowest `sort_order` wins.
 */
async function getOpeningThumbnailFens(repertoireIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (repertoireIds.length === 0) return map;

  const rows = await db
    .select({ repertoireId: repertoireOpenings.repertoireId, fen: chessOpenings.fen })
    .from(repertoireOpenings)
    .innerJoin(chessOpenings, eq(chessOpenings.id, repertoireOpenings.openingId))
    .where(inArray(repertoireOpenings.repertoireId, repertoireIds))
    .orderBy(asc(chessOpenings.sortOrder));

  for (const row of rows) {
    if (!map.has(row.repertoireId)) map.set(row.repertoireId, row.fen);
  }
  return map;
}

/** The columns every card list selects: the row itself plus its author. */
export const REPERTOIRE_CARD_COLUMNS = {
  repertoire: repertoires,
  profile: AUTHOR_PROFILE_COLUMNS,
};

export type RepertoireCardRow = {
  repertoire: Repertoire;
  profile: AuthorProfile | null;
};

/**
 * Attach the card thumbnail to freshly selected rows. One extra query for the
 * whole page rather than a join, since the thumbnail needs the lowest-sorting
 * of possibly several linked openings.
 */
export async function toCards(rows: RepertoireCardRow[]): Promise<RepertoireWithProfile[]> {
  const openingFens = await getOpeningThumbnailFens(rows.map((r) => r.repertoire.id));

  return rows.map((row) => ({
    repertoire: row.repertoire,
    // A left join on a deleted author yields a row of nulls, not no row.
    profile: row.profile?.username ? row.profile : null,
    thumbnailFen: orientFenForSide(
      openingFens.get(row.repertoire.id) ?? row.repertoire.startingFen ?? STARTING_FEN,
      row.repertoire.side
    ),
  }));
}

/** Ordering offered on the opening page's Repertoires tab. */
export type RepertoireSort = 'new' | 'popular';

/** {@link publicRepertoiresOnly}, optionally narrowed to one side (catalog filter). */
function publicRepertoiresForSide(side?: Side) {
  return side ? and(eq(repertoires.side, side), publicRepertoiresOnly()) : publicRepertoiresOnly();
}

/** {@link publicRepertoiresOnly} narrowed to repertoires linked to one opening. */
function publicRepertoiresForOpening(openingSlug: string) {
  return and(eq(chessOpenings.slug, openingSlug), publicRepertoiresOnly());
}

/**
 * The "who has prepared this opening" panel on the opening topic page.
 *
 * `popular` orders by like count (the same polymorphic `likes` rows the cards
 * render), newest first among ties, so a repertoire nobody has liked yet still
 * has a stable place.
 *
 * `viewerId` drops the signed-in reader's blocked counterparties, exactly as
 * {@link listPublicRepertoires} does for the catalog; the anonymous and
 * crawler reads see every public course. {@link countPublicRepertoiresForOpening}
 * stays viewer-independent for the same Data Cache reason, so for a viewer
 * with a block the panel can hold fewer cards than the tab label counts, or
 * none at all.
 */
export async function listPublicRepertoiresForOpening(
  openingSlug: string,
  limit: number,
  sort: RepertoireSort = 'new',
  viewerId?: string
): Promise<RepertoireWithProfile[]> {
  const likeCount = db.$count(
    likes,
    and(eq(likes.targetType, 'repertoire'), eq(likes.targetId, repertoires.id))
  );

  const rows = await db
    .select(REPERTOIRE_CARD_COLUMNS)
    .from(repertoireOpenings)
    .innerJoin(chessOpenings, eq(chessOpenings.id, repertoireOpenings.openingId))
    .innerJoin(repertoires, eq(repertoires.id, repertoireOpenings.repertoireId))
    .leftJoin(profiles, presentableProfileJoinOn(repertoires.userId))
    .where(
      and(
        publicRepertoiresForOpening(openingSlug),
        await excludeBlockedAuthors(repertoires.userId, viewerId)
      )
    )
    .orderBy(
      ...(sort === 'popular'
        ? [desc(likeCount), desc(repertoires.publishedAt)]
        : [desc(repertoires.publishedAt)])
    )
    .limit(limit);

  return toCards(rows);
}

/**
 * How many public repertoires cover an opening — for the tab label, which must
 * show the true total even though the panel itself renders only the first page
 * of cards.
 */
export const countPublicRepertoiresForOpening = unstable_cache(
  async (openingSlug: string): Promise<number> => {
    const [row] = await db
      .select({ value: count() })
      .from(repertoireOpenings)
      .innerJoin(chessOpenings, eq(chessOpenings.id, repertoireOpenings.openingId))
      .innerJoin(repertoires, eq(repertoires.id, repertoireOpenings.repertoireId))
      .where(publicRepertoiresForOpening(openingSlug));

    return row?.value ?? 0;
  },
  ['public-repertoire-count-for-opening'],
  { tags: [REPERTOIRE_CATALOG_CACHE_TAG], revalidate: 3600 }
);

/**
 * Every live public repertoire, newest-published first — the /repertoires
 * catalog.
 *
 * Repertoires are UGC surfaced to everyone (the feature is concealed only by
 * not being linked from global nav yet, not by being private), so this powers
 * the signed-out-visible catalog. Filters on `status = 'public'` — this
 * excludes `building` (not yet ready to show) for free, and a future
 * "make private" toggle must never leak a private course here either. Sorts
 * on `published_at`, not `created_at`: a course can sit in `building` for a
 * while before publishing, and should read as new when it finally does.
 *
 * `viewerId` names the signed-in reader, whose blocked counterparties are left
 * out of the page; omit it for the anonymous and crawler reads, which see the
 * catalog whole. {@link countPublicRepertoires} is not narrowed to match —
 * it is a Data Cache entry keyed without the viewer, so a per-viewer
 * denominator would publish one reader's block list to the next reader of the
 * cache. The page therefore renders a few cards short of its stated total for
 * a viewer with a block.
 */
export async function listPublicRepertoires(
  limit: number,
  offset: number,
  side?: Side,
  viewerId?: string
): Promise<RepertoireWithProfile[]> {
  const rows = await runPaginatedSelect(
    db
      .select(REPERTOIRE_CARD_COLUMNS)
      .from(repertoires)
      .leftJoin(profiles, presentableProfileJoinOn(repertoires.userId))
      .$dynamic(),
    {
      where: and(
        publicRepertoiresForSide(side),
        await excludeBlockedAuthors(repertoires.userId, viewerId)
      ),
      orderBy: [desc(repertoires.publishedAt)],
      limit,
      offset,
    }
  );

  return toCards(rows);
}

/**
 * Total live public repertoires (optionally for one side) — pagination denominator.
 *
 * @design Why the catalog COUNTs sit in the Data Cache
 * Both this and {@link countPublicRepertoiresForOpening} are denominators
 * read by every render of `/repertoires` and of each opening topic page, and
 * each read spent a pooled connection. The session pooler's budget is shared
 * across all warm instances, so a crawler sweeping those pages in four
 * locales had the COUNTs refused with `EMAXCONNSESSION`; `/repertoires`
 * answered 500 (Sentry BLINDFOLD-CHESS-WEB-5T / -5V, 2026-08-22). The counts
 * change at runtime, so correctness rests on the writers: every mutation in
 * `./mutations.ts` that can change which courses are public, or which
 * openings they hang off, expires {@link REPERTOIRE_CATALOG_CACHE_TAG}
 * immediately. The hourly timer only covers writes outside that module.
 */
export const countPublicRepertoires = unstable_cache(
  async (side?: Side): Promise<number> => countRows(repertoires, publicRepertoiresForSide(side)),
  ['public-repertoire-count'],
  { tags: [REPERTOIRE_CATALOG_CACHE_TAG], revalidate: 3600 }
);

/** A user's own live (non-deleted) repertoires, newest first, with author. */
export async function listRepertoiresForUser(userId: string): Promise<RepertoireWithProfile[]> {
  const rows = await db
    .select(REPERTOIRE_CARD_COLUMNS)
    .from(repertoires)
    .leftJoin(profiles, presentableProfileJoinOn(repertoires.userId))
    .where(and(eq(repertoires.userId, userId), isNull(repertoires.deletedAt)))
    .orderBy(desc(repertoires.createdAt));

  return toCards(rows);
}

/**
 * A user's own `building` repertoires, newest first — never public (excluded
 * from every catalog query above), so this is their only listing surface
 * short of the direct detail URL. Powers the owner-only "in progress" section
 * on /repertoires.
 */
export async function listBuildingRepertoiresForUser(
  userId: string
): Promise<RepertoireWithProfile[]> {
  const rows = await db
    .select(REPERTOIRE_CARD_COLUMNS)
    .from(repertoires)
    .leftJoin(profiles, presentableProfileJoinOn(repertoires.userId))
    .where(
      and(
        eq(repertoires.userId, userId),
        eq(repertoires.status, 'building'),
        isNull(repertoires.deletedAt)
      )
    )
    .orderBy(desc(repertoires.createdAt));

  return toCards(rows);
}

/**
 * A user's live repertoires for one side, each with its live lines — the kata
 * check's input (a game is only compared against repertoires prepared for the
 * colour the player actually held). Excludes `building` repertoires: a course
 * still being assembled is too thin to check a game against without
 * manufacturing false deviations. `private` is included on purpose — see
 * {@link getRepertoireCheckReport}, this is an owner-scoped lookup, never
 * another user's repertoires, so visibility is irrelevant here.
 */
export async function listRepertoiresWithLinesForSide(
  userId: string,
  side: Side
): Promise<{ repertoire: Repertoire; lines: RepertoireLine[] }[]> {
  const reps = await db
    .select()
    .from(repertoires)
    .where(
      and(
        eq(repertoires.userId, userId),
        eq(repertoires.side, side),
        ne(repertoires.status, 'building'),
        isNull(repertoires.deletedAt)
      )
    )
    .orderBy(desc(repertoires.createdAt));
  if (reps.length === 0) return [];

  const allLines = (
    await db
      .select({ line: repertoireLines })
      .from(repertoireLines)
      .leftJoin(repertoireChapters, eq(repertoireChapters.id, repertoireLines.chapterId))
      .where(
        and(
          inArray(
            repertoireLines.repertoireId,
            reps.map((r) => r.id)
          ),
          isNull(repertoireLines.deletedAt)
        )
      )
      .orderBy(...linesInDisplayOrder)
  ).map((row) => row.line);

  const byRepertoire = new Map<string, RepertoireLine[]>();
  for (const line of allLines) {
    const bucket = byRepertoire.get(line.repertoireId);
    if (bucket) bucket.push(line);
    else byRepertoire.set(line.repertoireId, [line]);
  }
  return reps.map((repertoire) => ({
    repertoire,
    lines: byRepertoire.get(repertoire.id) ?? [],
  }));
}

/**
 * A line plus the name of the chapter it is filed under, denormalised off the
 * ordering join. NULL means the unfiled bucket — which is every line in a
 * course that has no chapters, so a reader of such a course sees no headings
 * at all rather than one called "Unfiled".
 */
export type RepertoireLineWithChapter = RepertoireLine & { chapterName: string | null };

export type RepertoireWithLines = {
  repertoire: Repertoire;
  lines: RepertoireLineWithChapter[];
  profile: AuthorProfile | null;
};

export type RepertoireForViewer = RepertoireWithLines & {
  /** Whether the requesting viewer owns this repertoire (gates annotation edits). */
  isOwner: boolean;
};

/**
 * The read-path visibility gate (see {@link getRepertoireForViewer}). `public`
 * is open to everyone; `followers_only` additionally admits a viewer who
 * follows the (live) author; `private` and `building` are owner-only. The owner
 * always sees their own course regardless of tier.
 */
async function canViewRepertoire(
  repertoire: Repertoire,
  viewerId: string | null,
  isOwner: boolean
): Promise<boolean> {
  if (isOwner) return true;
  if (repertoire.status === 'public') return true;
  if (repertoire.status === 'followers_only') {
    // A SET-NULL author (deleted account) leaves nobody to follow → hidden.
    return repertoire.userId != null && (await isFollowing(viewerId, repertoire.userId));
  }
  // 'private' | 'building' — owner only, and isOwner was already false here.
  return false;
}

/**
 * A single repertoire with its lines + author profile, for the public-facing
 * detail / line pages.
 *
 * @design Visibility is a HARD gate
 *
 * `public` is viewable by anyone; the restricted tiers are enforced here, not
 * merely hidden from listings:
 *   - `followers_only` → owner, or a viewer who follows the author
 *   - `private` / `building` → owner only
 * A viewer who fails the gate gets `null` (→ 404), same as a missing/deleted
 * repertoire — the content and its lines never leave the server. This is a
 * deliberate departure from the repertoire's original soft-privacy model: once
 * a user makes a course followers-only or private, URL knowledge
 * alone must not defeat it. The `isOwner` flag still gates owner-only
 * affordances (delete, annotate, publish, change visibility).
 *
 * `viewerId` is null for anonymous visitors.
 *
 * Wrapped in `React.cache` for per-request deduplication: `generateMetadata`
 * and the page body both need the repertoire (the title/canonical come from
 * the row itself), and without this each render would pay the queries twice.
 */
export const getRepertoireForViewer = cache(async function getRepertoireForViewer(
  id: string,
  viewerId: string | null
): Promise<RepertoireForViewer | null> {
  // Same live-author LEFT JOIN as the catalog lists, so the detail page shows
  // (or hides) a deleted author exactly like the cards that link to it.
  const [row]: RepertoireCardRow[] = await db
    .select(REPERTOIRE_CARD_COLUMNS)
    .from(repertoires)
    .leftJoin(profiles, presentableProfileJoinOn(repertoires.userId))
    .where(and(eq(repertoires.id, id), isNull(repertoires.deletedAt)))
    .limit(1);
  if (!row) return null;
  const { repertoire } = row;

  const isOwner = viewerId != null && repertoire.userId === viewerId;

  if (!(await canViewRepertoire(repertoire, viewerId, isOwner))) return null;

  // The chapter is joined for ordering anyway, so its name rides along rather
  // than costing a second query: every read surface that lists lines wants to
  // show the heading a line sits under.
  const lines: RepertoireLineWithChapter[] = (
    await db
      .select({ line: repertoireLines, chapterName: repertoireChapters.name })
      .from(repertoireLines)
      .leftJoin(repertoireChapters, eq(repertoireChapters.id, repertoireLines.chapterId))
      .where(
        and(eq(repertoireLines.repertoireId, repertoire.id), isNull(repertoireLines.deletedAt))
      )
      .orderBy(...linesInDisplayOrder)
  ).map((row) => ({ ...row.line, chapterName: row.chapterName }));

  // A left join on a deleted author yields a row of nulls, not no row.
  const profile = row.profile?.username ? row.profile : null;

  return { repertoire, lines, profile, isOwner };
});

/**
 * A single line of a viewable repertoire, addressed by its stable `line_no`.
 * Wraps `getRepertoireForViewer` + the lookup the line detail and edit pages
 * both did inline. Returns null when the repertoire isn't visible or the line
 * doesn't exist.
 *
 * `lines` carries the repertoire's full (seq-ordered) line set alongside the
 * addressed one, so the line detail page can render the same line-switching
 * list the repertoire page has without a second round-trip — the underlying
 * query already fetched them.
 */
export async function getRepertoireLineForViewer(
  id: string,
  lineNo: number,
  viewerId: string | null
): Promise<{
  repertoire: Repertoire;
  line: RepertoireLineWithChapter;
  lines: RepertoireLineWithChapter[];
  /** The repertoire author's live profile (null for anon/deleted), so the line
   *  page can show the same "Created by" attribution the detail page does. */
  profile: AuthorProfile | null;
  isOwner: boolean;
} | null> {
  const data = await getRepertoireForViewer(id, viewerId);
  if (!data) return null;
  const line = data.lines.find((l) => l.lineNo === lineNo);
  if (!line) return null;
  return {
    repertoire: data.repertoire,
    line,
    lines: data.lines,
    profile: data.profile,
    isOwner: data.isOwner,
  };
}

/**
 * A repertoire's chapters in display order — the headings the arrange page
 * lays out between the lines. Not folded into {@link getRepertoireForViewer}:
 * every page loads that, and only this one needs the headings themselves (the
 * others need chapters solely to ORDER the lines, which the join already does).
 */
export async function listChaptersForRepertoire(
  repertoireId: string
): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: repertoireChapters.id, name: repertoireChapters.name })
    .from(repertoireChapters)
    .where(eq(repertoireChapters.repertoireId, repertoireId))
    .orderBy(asc(repertoireChapters.seq));
}

/**
 * Owner gate shared by the repertoire's write paths (annotations, line edits).
 * The app DB connection bypasses RLS, so ownership is enforced here; a deleted
 * or missing repertoire is treated as not found.
 */
export async function assertRepertoireOwner(
  repertoireId: string,
  viewerId: string
): Promise<'unauthorized' | 'notFound' | null> {
  const [row] = await db
    .select({ userId: repertoires.userId })
    .from(repertoires)
    .where(and(eq(repertoires.id, repertoireId), isNull(repertoires.deletedAt)))
    .limit(1);
  // The fetch filters deleted rows, so this yields 'notFound' | 'unauthorized' | null.
  return guardOwnership(row, viewerId) as 'unauthorized' | 'notFound' | null;
}

/**
 * Existence + owner lookup that ignores visibility: the owner id of any
 * repertoire that is not deleted, whatever its tier. For server-internal use
 * where the caller already holds the right to the repertoire (notifying its
 * owner about a chunk link the line page let a viewer add). Anything driven by
 * a client-supplied id uses {@link getRepertoireVisibleTo} instead.
 */
export async function getRepertoireById(id: string): Promise<{ userId: string | null } | null> {
  const [row] = await db
    .select({ userId: repertoires.userId })
    .from(repertoires)
    .where(and(eq(repertoires.id, id), isNull(repertoires.deletedAt)))
    .limit(1);
  return row ?? null;
}

/**
 * The gate for everything a viewer does to a repertoire by id other than
 * loading its page: commenting on it or on one of its moves, replying, liking
 * a comment, liking the repertoire, paging through its comments. Returns the
 * owner id (the notification recipient) when the repertoire is live and
 * `viewerId` passes the same {@link canViewRepertoire} tiers as the read path;
 * null otherwise, so a restricted repertoire is indistinguishable from a
 * missing one.
 *
 * These actions take the repertoire id as an argument, so the page that
 * rendered the form having passed the gate proves nothing — the id arrives
 * over the wire and can name any repertoire. Checking only that the row
 * exists let a signed-in stranger post into, and anyone read the comments of,
 * a private or followers-only course whose id they had learned.
 *
 * `viewerId` is null for anonymous visitors. A malformed id is null too,
 * rather than a failed uuid cast.
 */
export async function getRepertoireVisibleTo(
  id: string,
  viewerId: string | null
): Promise<{ userId: string | null } | null> {
  if (!isValidUUID(id)) return null;
  const [repertoire] = await db
    .select()
    .from(repertoires)
    .where(and(eq(repertoires.id, id), isNull(repertoires.deletedAt)))
    .limit(1);
  if (!repertoire) return null;

  const isOwner = viewerId != null && repertoire.userId === viewerId;
  if (!(await canViewRepertoire(repertoire, viewerId, isOwner))) return null;
  return { userId: repertoire.userId };
}
