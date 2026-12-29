/**
 * The edit history of a puzzle or position-memory problem as the app is sent
 * it: what each edit changed, newest first.
 *
 * It is read with the web history page's own query
 * (`listContentRevisionsForPosition`), so the two never differ in which edits
 * a problem has. What they share ends there: the web draws a change as one
 * line of text and the app as boards and lines of moves, and the web shows
 * every text whatever its check says, as it does on the problem's page.
 *
 * **Who is answered.** Whoever the app offers the problem itself
 * (`offeredProblemSql`), signed out included for a featured one: a player who
 * solved it earlier must be able to see that it changed. It is the gate of
 * the problem's page, like, author and comments, so the history of a problem
 * in a list always opens, and the history of one the viewer reported, or
 * whose author they blocked, goes away with the problem.
 *
 * **Which texts are sent.** The position and the moves always are: they are
 * structure that was validated when it was written. The earlier titles,
 * descriptions and notes are a member's text, which the app may show another
 * member only when it is filtered and can be reported. So they are sent
 *
 * - to the author, whose own words they are, checked or not; and
 * - to another viewer when the text check passed the edit's own text **and**
 *   the problem meets the rules of another member's problem
 *   (`memberProblemSql`).
 *
 * The second holds for a featured problem too. An operator who features a
 * problem vouches for the text it has now, not for the texts it had before.
 * And a signed-out viewer is sent none, because they can neither report the
 * problem nor block its author. Anyone not sent the texts is still told which
 * fields changed. Leaving out the whole edit until its text is checked would
 * also hide that the position or the answer changed, which is what the
 * history is for.
 *
 * **No editor is sent.** Only a problem's author can edit its content, and
 * the problem's page already names the author under the rules for showing a
 * member (`problem-author.ts`). Naming them here again would need those rules
 * a second time. The query joins the editor's profile for the web; it is
 * dropped here.
 */
import { isPlainObject } from '@blindfold-chess/features/common';
import type {
  MobileProblemHistory,
  MobileProblemRevision,
  MobileProblemRevisionChange,
} from '@blindfold-chess/features/mobile-api';
import type { PuzzleSolutionMove } from '@blindfold-chess/features/puzzle';
import { sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { positions } from '@/lib/db/schema';
import { listContentRevisionsForPosition } from '@/lib/positions/content-revision-queries';
import type { PositionKind } from '@/lib/positions/kind';
import { isValidUUID } from '@/lib/validations/uuid';

import { memberProblemSql, offeredProblemSql } from './offered-problem';

/** The columns of a `position_content_revisions` row the app's copy is made of. */
export type ProblemRevisionRow = {
  id: string;
  createdAt: Date;
  changes: Record<string, { from: unknown; to: unknown }>;
};

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** The stored solution lines, without any part that is not of the expected shape. */
function toSolution(value: unknown): PuzzleSolutionMove[][] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(Array.isArray)
    .map((line: unknown[]) =>
      line.flatMap((move) =>
        isPlainObject(move) && typeof move.san === 'string'
          ? [{ san: move.san, note: textOrNull(move.note) }]
          : []
      )
    );
}

const hasNote = (solution: PuzzleSolutionMove[][]): boolean =>
  solution.some((line) => line.some((move) => Boolean(move.note)));

const withoutNotes = (solution: PuzzleSolutionMove[][]): PuzzleSolutionMove[][] =>
  solution.map((line) => line.map(({ san }) => ({ san, note: null })));

/**
 * One recorded edit as the app is sent it. `mayReadText` is whether the
 * viewer may read the member's text in this edit (the module comment says who
 * may); this function only applies it.
 *
 * The position and the moves are sent either way: they were validated as
 * chess when they were written and are no text of the member's. Without
 * `mayReadText` a title or description is sent as `withheld`, that is, as
 * changed but with neither value, and every note as `null`, with
 * `notesWithheld` when there was one to read.
 *
 * `changes` is JSON whose set of fields is open; what is sent is a closed
 * set, always in the same order. A field not listed here is dropped, because
 * an app built before that field existed could not draw it. The edit itself
 * is kept even when nothing of it is left: dropping it would hide that the
 * problem was edited at all, and the app says instead that it cannot show the
 * change. A value of the wrong shape is treated as missing, not as an error,
 * so one bad row does not take the whole history away.
 */
export function toMobileProblemRevision(
  row: ProblemRevisionRow,
  mayReadText: boolean
): MobileProblemRevision {
  const sidesOf = (key: string): { from?: unknown; to?: unknown } | undefined => {
    if (!isPlainObject(row.changes) || !Object.hasOwn(row.changes, key)) return undefined;
    const change: unknown = row.changes[key];
    return isPlainObject(change) ? change : {};
  };

  const textChange = (field: 'title' | 'description'): MobileProblemRevisionChange[] => {
    const sides = sidesOf(field);
    if (!sides) return [];
    return mayReadText
      ? [{ field, from: textOrNull(sides.from), to: textOrNull(sides.to) }]
      : [{ field, withheld: true }];
  };

  const fenChange = (): MobileProblemRevisionChange[] => {
    const sides = sidesOf('fen');
    return typeof sides?.from === 'string' && typeof sides.to === 'string'
      ? [{ field: 'fen', from: sides.from, to: sides.to }]
      : [];
  };

  const solutionChange = (): MobileProblemRevisionChange[] => {
    const sides = sidesOf('solutionMoves');
    if (!sides) return [];
    const from = toSolution(sides.from);
    const to = toSolution(sides.to);
    return mayReadText
      ? [{ field: 'solution', from, to, notesWithheld: false }]
      : [
          {
            field: 'solution',
            from: withoutNotes(from),
            to: withoutNotes(to),
            notesWithheld: hasNote(from) || hasNote(to),
          },
        ];
  };

  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    changes: [
      ...textChange('title'),
      ...fenChange(),
      ...textChange('description'),
      ...solutionChange(),
    ],
  };
}

/**
 * The edit history of the problem `id` for `viewerId` (`undefined` when signed
 * out), or `null` when `id` is not a problem of `kind` the app offers them.
 * The module comment says which texts it carries for whom.
 */
export async function loadMobileProblemHistory(
  kind: PositionKind,
  id: string,
  viewerId?: string
): Promise<MobileProblemHistory | null> {
  if (!isValidUUID(id)) return null;
  const [problem] = await db
    .select({
      userId: positions.userId,
      // NULL, like false, is "no": a problem whose text was never checked
      // compares a NULL verdict.
      meetsMemberRules:
        viewerId === undefined
          ? sql<boolean | null>`false`
          : sql<boolean | null>`${memberProblemSql(viewerId)}`,
    })
    .from(positions)
    .where(offeredProblemSql(kind, id, viewerId))
    .limit(1);
  if (!problem) return null;

  const isAuthor = viewerId !== undefined && problem.userId === viewerId;
  const revisions = await listContentRevisionsForPosition(id);
  return {
    revisions: revisions.map(({ revision }) =>
      toMobileProblemRevision(
        revision,
        isAuthor || (problem.meetsMemberRules === true && revision.contentCheckVerdict === 'passed')
      )
    ),
  };
}
