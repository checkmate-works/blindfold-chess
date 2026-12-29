import { type SQL, and, eq, exists, isNotNull, isNull, not, or, sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { isLiveProfile, presentableProfileJoinOn } from '@/lib/db/profile-select';
import {
  featuredMemoryPositions,
  featuredPuzzles,
  positionContentRevisions,
  positions,
  problemTextPassedSql,
  profiles,
  userBlocks,
} from '@/lib/db/schema';
import type { PositionKind } from '@/lib/positions/kind';
import { isValidUUID } from '@/lib/validations/uuid';

import { nameableMemberSql } from './nameable-member';
import { viewerOpenReportSql } from './viewer-open-report';

/**
 * The live problems of `kind` an operator featured: the ones the app offers
 * everyone, signed in or not.
 */
export function featuredProblemSql(kind: PositionKind): SQL {
  const featuredSet = kind === 'puzzle' ? featuredPuzzles : featuredMemoryPositions;
  return exists(
    db
      .select({ positionId: featuredSet.positionId })
      .from(featuredSet)
      .where(eq(featuredSet.positionId, positions.id))
  );
}

/**
 * Another member's problem that nobody featured, as a member may be shown it.
 * The rules are those of a chunk (`chunks.ts`), all of which must hold:
 *
 * - **The problem's current text passed the text check** (the title, the
 *   description and the notes on a puzzle's moves, `problemTextPassedSql`).
 * - **Its author can be named** (`nameableMemberSql`): an account, a public
 *   profile with a username, and no suspension. Nobody could be blocked for a
 *   problem whose author cannot be.
 * - **The viewer and the author are not in a block relationship**, either way.
 * - **The viewer has no open report on it.**
 * - **The viewer is a registered member** (a username, no suspension): only
 *   one can report the problem or block its author. It is a condition here,
 *   not left to the routes, because a problem's page and its like are read
 *   without asking for a username.
 *
 * The blocks are read inside the condition, so every caller of
 * {@link offeredProblemsSql} applies them without having to pass them in.
 *
 * The earlier texts of a problem, which its edit history holds, are another
 * member's text as much as the current one, so the history
 * (`problem-history.ts`) sends them under this same condition, plus the
 * verdict of the edit's own text, which the first rule does not cover. It
 * asks this of a featured problem too: featuring lets everyone read the text
 * the operator read, not the texts that came before it.
 */
export function memberProblemSql(viewerId: string): SQL {
  return and(
    problemTextPassedSql(),
    exists(
      db
        .select({ id: profiles.id })
        .from(profiles)
        // No blocked ids: the blocks are the next condition.
        .where(
          and(presentableProfileJoinOn(positions.userId), nameableMemberSql(positions.userId, []))
        )
    ),
    not(
      exists(
        db
          .select({ id: userBlocks.id })
          .from(userBlocks)
          .where(
            or(
              and(eq(userBlocks.blockerId, viewerId), eq(userBlocks.blockedId, positions.userId)),
              and(eq(userBlocks.blockerId, positions.userId), eq(userBlocks.blockedId, viewerId))
            )
          )
      )
    ),
    not(viewerOpenReportSql(viewerId, 'position', positions.id)),
    exists(
      db
        .select({ id: profiles.id })
        .from(profiles)
        .where(and(eq(profiles.id, viewerId), isNotNull(profiles.username), isLiveProfile()))
    )
  ) as SQL;
}

/**
 * The `WHERE` on `positions` for the problems of `kind` the app offers
 * `viewerId`: the live ones that an operator featured, that the viewer
 * wrote, or that another member wrote and that pass
 * {@link memberProblemSql}. Without a viewer, only the featured set.
 *
 * This is the one gate of a problem in the app: its page, its like, its
 * author, its comments, its edit history, and every list, feed item and notification that
 * leads to it. What a list shows therefore always opens. The viewer's own is
 * their own content and needs no check.
 */
export function offeredProblemsSql(kind: PositionKind, viewerId?: string): SQL {
  const featured = featuredProblemSql(kind);
  return and(
    eq(positions.type, kind),
    isNull(positions.deletedAt),
    viewerId === undefined
      ? featured
      : or(featured, eq(positions.userId, viewerId), memberProblemSql(viewerId))
  ) as SQL;
}

/** {@link offeredProblemsSql} for the one problem `id`. */
export function offeredProblemSql(kind: PositionKind, id: string, viewerId?: string): SQL {
  return and(eq(positions.id, id), offeredProblemsSql(kind, viewerId)) as SQL;
}

/**
 * SQL: when the problem's newest recorded edit was made, or NULL when none is
 * recorded. For a query whose rows are `positions`.
 *
 * @design `positions.id` is spelled out inside the subquery
 * Drizzle drops the table name of a column it renders in the select list of a
 * query over a single table. Inside the subquery a bare `id` would mean the
 * revision's own id, and every problem would come out as never edited.
 */
function lastEditedAtSql(): SQL<Date | null> {
  return sql`(
    select max(revision.created_at) from ${positionContentRevisions} as revision
    where revision.position_id = ${positions}.${sql.identifier('id')}
  )`.mapWith(positionContentRevisions.createdAt);
}

/**
 * The problem's own fields, or `null` when it is not one offered to
 * `viewerId`. `lastEditedAt` travels with them, so that the problem's page
 * knows from its first frame whether there is an edit history to open.
 */
export async function readOfferedProblem(kind: PositionKind, id: string, viewerId?: string) {
  if (!isValidUUID(id)) return null;
  const [row] = await db
    .select({
      id: positions.id,
      title: positions.title,
      fen: positions.fen,
      description: positions.description,
      lastEditedAt: lastEditedAtSql(),
    })
    .from(positions)
    .where(offeredProblemSql(kind, id, viewerId))
    .limit(1);
  return row ?? null;
}
