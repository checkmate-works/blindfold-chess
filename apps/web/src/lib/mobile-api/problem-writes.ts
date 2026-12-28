/**
 * Problem Writes for the App (アプリからの問題の編集・削除) — what a member
 * does to a published puzzle or position-memory problem of their own from the
 * app: read what an edit starts from, save the edit, delete the problem. Each
 * write is the web's own core (`updatePositionEntryForUser`,
 * `deletePositionEntryForUser`) with the author taken from the bearer token
 * instead of the cookie session, so the rules, the edit history, the cache
 * expiry and the text check are the web's to the letter.
 *
 * @design What an edit starts from has an endpoint of its own
 * `GET …/[id]` is open: it sends a featured problem to anyone. The edit
 * needs the tag ids too, and those are the author's alone, so adding them
 * there would make one answer mean two things depending on who asks.
 * `GET …/[id]/edit` answers the author and nobody else.
 *
 * @design No profile is asked for
 * The routes use `authorizeMobileRequest`, not `authorizeMobileMember`. The
 * web's cores do not ask for a profile either: these act on a row the member
 * already owns, and refusing a member without a username would strand them
 * with content they cannot correct or remove. The rate limits are the web's
 * own actions, so the web and the app draw on one budget.
 *
 * @design One answer for every problem that is not the member's to edit
 * Missing, deleted, someone else's or of the other kind: all of them are 404
 * `notFound`, for the read, the edit and the deletion alike. A write route
 * must not tell a member that a hidden or deleted problem exists.
 *
 * @design Tags are written only when sent
 * The app sends `themeIds` / `chunkIds` only when the author changed them,
 * and a list left out stays as it is stored (the core reads "omitted" as
 * "keep", and an array as the whole new list). Accepting an edit request adds
 * tags without touching `positions.updated_at`, so an app that always sent
 * back the tags it opened with would silently remove a tag accepted in the
 * meantime, and nothing could detect it.
 */
import { validateFen, validateMoveSequence } from '@blindfold-chess/features/chess-core';
import { isPlainObject } from '@blindfold-chess/features/common';
import type {
  MobileProblemEditSource,
  MobileProblemUpdateRequest,
  MobileProblemUpdated,
} from '@blindfold-chess/features/mobile-api';
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_DRAFT_MAX_TAG_IDS,
  POSITION_TITLE_MAX_LENGTH,
  PUZZLE_NOTE_MAX_LENGTH,
  type PositionDraftSolutionMove,
} from '@blindfold-chess/features/position-draft';
import { MAX_SOLUTION_MOVES } from '@blindfold-chess/features/puzzle';
import { and, eq, isNull } from 'drizzle-orm';
import 'server-only';

import { db, positionChunks, positionThemes, positions, puzzleSolutions } from '@/lib/db';
import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import type { PositionKind } from '@/lib/positions/kind';
import { replacePuzzleSolution } from '@/lib/positions/puzzle-solution-writes';
import { filterLiveTagIds } from '@/lib/positions/tag-validation';
import {
  deletePositionEntryForUser,
  updatePositionEntryForUser,
} from '@/lib/positions/user-position-mutations';
import {
  normalizePuzzleMoves,
  validatePositionMutationData,
  validatePuzzleMutationData,
} from '@/lib/positions/validation';
import { isValidUUID } from '@/lib/validations/uuid';

/** A refusal as the route answers it: the app's error code and its HTTP status. */
export type ProblemRefusal = { error: string; status: number };

const NOT_FOUND: ProblemRefusal = { error: 'notFound', status: 404 };
const MALFORMED: ProblemRefusal = { error: 'invalidInput', status: 400 };

const REFUSALS: Record<string, ProblemRefusal> = {
  notFound: NOT_FOUND,
  unauthorized: NOT_FOUND,
  alreadyDeleted: NOT_FOUND,
  // Sent as it is: the app recognises the terms refusal by this very string.
  [TERMS_ACCEPTANCE_REQUIRED_ERROR]: { error: TERMS_ACCEPTANCE_REQUIRED_ERROR, status: 403 },
};

/**
 * The answer for an error code of the shared cores. Missing, someone else's,
 * deleted and of the other kind are one answer, 404 `notFound`: telling them
 * apart would let a write route reveal that a hidden or deleted problem
 * exists.
 *
 * Any other code is one of the core's validation messages, which are English
 * sentences for the web's form. {@link readProblemUpdateRequest} has already
 * refused what the app's form can get wrong, each under a code, so what is
 * left here is a request the app did not build.
 */
export function toProblemRefusal(code: string): ProblemRefusal {
  return REFUSALS[code] ?? { error: 'invalidInput', status: 422 };
}

/** An edit whose every field passed; the text is trimmed, a note is never empty. */
export type ValidProblemWrite = {
  fen: string;
  title: string;
  description: string;
  /** Empty for a position-memory problem. */
  solution: PuzzleSolutionMove[];
  /** `undefined` leaves the stored tags as they are. */
  themeIds: string[] | undefined;
  chunkIds: string[] | undefined;
};

function isSolution(value: unknown): value is PositionDraftSolutionMove[] {
  return (
    Array.isArray(value) &&
    value.every(
      (move) => isPlainObject(move) && typeof move.san === 'string' && typeof move.note === 'string'
    )
  );
}

function isOptionalTagList(value: unknown): value is string[] | undefined {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.length <= POSITION_DRAFT_MAX_TAG_IDS &&
      value.every((id) => typeof id === 'string'))
  );
}

/**
 * The body of an edit, or the refusal for what the app's form can get wrong,
 * under a code the app has a message for (422). A body of the wrong shape is
 * 400 `invalidInput`. The core validates the content again.
 */
export function readProblemUpdateRequest(
  body: unknown,
  kind: PositionKind
): ValidProblemWrite | ProblemRefusal {
  const invalid = (error: string): ProblemRefusal => ({ error, status: 422 });
  if (!isPlainObject(body)) return MALFORMED;
  const input = body as Partial<Record<keyof MobileProblemUpdateRequest, unknown>>;
  const { themeIds, chunkIds } = input;

  if (
    typeof input.fen !== 'string' ||
    typeof input.title !== 'string' ||
    typeof input.description !== 'string' ||
    !isOptionalTagList(themeIds) ||
    !isOptionalTagList(chunkIds)
  ) {
    return MALFORMED;
  }
  let solution: PuzzleSolutionMove[] = [];
  if (kind === 'puzzle') {
    if (!isSolution(input.solution)) return MALFORMED;
    solution = normalizePuzzleMoves(input.solution);
  }

  const title = input.title.trim();
  if (title.length === 0) return invalid('titleRequired');
  if (title.length > POSITION_TITLE_MAX_LENGTH) return invalid('titleTooLong');

  const description = input.description.trim();
  if (description.length > POSITION_DESCRIPTION_MAX_LENGTH) return invalid('descriptionTooLong');

  const fen = input.fen.trim();
  if (!validateFen(fen)) return invalid('positionInvalid');

  if (kind === 'puzzle') {
    if (solution.length === 0) return invalid('solutionRequired');
    if (
      solution.length > MAX_SOLUTION_MOVES ||
      solution.some(({ note }) => note !== null && note.length > PUZZLE_NOTE_MAX_LENGTH) ||
      !validateMoveSequence(
        fen,
        solution.map(({ san }) => san)
      ).valid
    ) {
      return invalid('solutionInvalid');
    }
  }

  return { fen, title, description, solution, themeIds, chunkIds };
}

/** The solution an edit of the puzzle starts from: its first line, the only one the form can hold. */
async function readSolution(positionId: string): Promise<PositionDraftSolutionMove[]> {
  const [row] = await db
    .select({ solutionMoves: puzzleSolutions.solutionMoves })
    .from(puzzleSolutions)
    .where(eq(puzzleSolutions.positionId, positionId))
    .limit(1);
  return (row?.solutionMoves ?? []).map(({ san, note }) => ({ san, note: note ?? '' }));
}

/**
 * What `userId`'s edit of their live problem `id` starts from, or `null` when
 * it is not theirs to edit (missing, someone else's, deleted, or of the other
 * kind). The tags are only those that can be attached now: the app's tag
 * screens could not show a dead one, so the author could not take it off.
 */
export async function readProblemEditSource(
  userId: string,
  kind: PositionKind,
  id: string
): Promise<MobileProblemEditSource | null> {
  // A string that is not a UUID would fail the whole statement on a uuid column.
  if (!isValidUUID(id)) return null;

  const [position] = await db
    .select({
      id: positions.id,
      fen: positions.fen,
      title: positions.title,
      description: positions.description,
    })
    .from(positions)
    .where(
      and(
        eq(positions.id, id),
        eq(positions.type, kind),
        eq(positions.userId, userId),
        isNull(positions.deletedAt)
      )
    )
    .limit(1);
  if (!position) return null;

  const [solution, themes, chunks] = await Promise.all([
    kind === 'puzzle' ? readSolution(position.id) : [],
    db
      .select({ id: positionThemes.termId })
      .from(positionThemes)
      .where(eq(positionThemes.positionId, position.id)),
    db
      .select({ id: positionChunks.chunkId })
      .from(positionChunks)
      .where(eq(positionChunks.positionId, position.id)),
  ]);
  const live = await filterLiveTagIds({
    themeIds: themes.map((theme) => theme.id),
    chunkIds: chunks.map((chunk) => chunk.id),
  });

  return {
    id: position.id,
    fen: position.fen,
    title: position.title,
    description: position.description ?? '',
    solution,
    themeIds: live.themeIds,
    chunkIds: live.chunkIds,
  };
}

/**
 * Saves `userId`'s edit of their problem `id`. The caller has authenticated
 * the member and charged `RATE_LIMITS.updatePuzzle` / `updatePosition`.
 *
 * Of the tags sent, those that can no longer be attached are dropped before
 * the core sees them. The core refuses the whole edit over one dead id, and
 * the app's tag screens list only live tags, so an author holding a tag that
 * was deleted meanwhile could neither take it off nor save. Such a tag cannot
 * be attached either way. A list that was not sent is passed on as
 * `undefined`, so the core leaves the stored one alone.
 */
export async function updateMobileProblem(
  userId: string,
  kind: PositionKind,
  id: string,
  write: ValidProblemWrite
): Promise<MobileProblemUpdated | ProblemRefusal> {
  if (!isValidUUID(id)) return NOT_FOUND;

  const { fen, title, description, solution, themeIds, chunkIds } = write;
  const live = await filterLiveTagIds({ themeIds: themeIds ?? [], chunkIds: chunkIds ?? [] });
  const content = { fen, title, description };

  const result = await updatePositionEntryForUser({
    userId,
    kind,
    data: {
      id,
      ...content,
      themeIds: themeIds && live.themeIds,
      chunkIds: chunkIds && live.chunkIds,
    },
    validate: (authorId) =>
      kind === 'puzzle'
        ? validatePuzzleMutationData({ ...content, solutionMoves: solution, userId: authorId })
        : validatePositionMutationData({ ...content, userId: authorId }),
    applyExtraWrites:
      kind === 'puzzle'
        ? (tx, positionId) => replacePuzzleSolution(tx, positionId, solution)
        : undefined,
  });
  return 'error' in result ? toProblemRefusal(result.error) : { id };
}

/**
 * Deletes `userId`'s problem `id` (a soft delete). The caller has
 * authenticated the member and charged `RATE_LIMITS.deletePuzzle` /
 * `deletePosition`.
 */
export async function deleteMobileProblem(
  userId: string,
  kind: PositionKind,
  id: string
): Promise<{ success: true } | ProblemRefusal> {
  if (!isValidUUID(id)) return NOT_FOUND;
  const result = await deletePositionEntryForUser({ userId, positionId: id, kind });
  return 'error' in result ? toProblemRefusal(result.error) : { success: true };
}
