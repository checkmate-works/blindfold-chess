/**
 * Problem Edit Requests for the App (アプリ向けパターンの提案) — the tags
 * members suggest adding to a puzzle or a position-memory problem
 * (`GET` / `POST /api/mobile/v1/puzzles/[id]/edit-requests`, the same under
 * `position-memory/[id]`, and `POST …/edit-requests/[id]/accept|reject|withdraw`).
 *
 * @description
 * A suggestion names themes and chunks to add, with an optional reason. The
 * reason is text a member wrote. The web lists a problem's suggestions to
 * every visitor; the app shows another member's suggestion to one person
 * only, **the problem's author**, who is the one it is addressed to and the
 * one who acts on it. Everyone else is sent their own pending suggestion and
 * nothing of anyone else's, not even how many there are. These are the rules
 * of a chunk's edit requests (`chunk-edit-requests.ts`), so the two cannot
 * differ in who sees what.
 *
 * The author is sent a suggestion only when all of these hold:
 *
 * - **(a) Its reason passed the text check**, or it has none
 *   (`positionEditRequestTextPassedSql`).
 * - **(b) Its proposer can be named**: an account, a public profile with a
 *   username, no suspension.
 * - **(c) The author and the proposer are not in a block relationship.**
 * - **(d) The author has no open report on the suggestion or on its proposer.**
 *
 * The proposer's own suggestion is exempt from (a), with `checked` its real
 * verdict.
 *
 * @design The tags are named under their own rules
 * A theme is a term of the operator's glossary and is sent as it is. A
 * chunk's title is text another member wrote, so a proposed chunk is named
 * only when the viewer may be shown that chunk anywhere else in the app
 * (`readMobileChunksByIds`). One that may not be named is counted
 * (`hiddenTagCount`), never described: the author then knows the suggestion
 * holds more than the screen shows before accepting it, and learns nothing
 * about why.
 *
 * @design Only what would be added
 * A suggestion is additive, so a proposed tag the problem already has changes
 * nothing and is left out, as on the web's list.
 *
 * @design Acting on a suggestion needs it shown
 * Accept and reject go through {@link resolveMobilePositionEditRequest},
 * which answers `notFound` for a suggestion the list would not send the
 * member, so the routes cannot be used to act on, or to detect, one the app
 * hid.
 */
import type {
  MobileChunkSummary,
  MobilePositionEditRequest,
  MobilePositionEditRequestAction,
  MobilePositionEditRequestSubmit,
  MobilePositionEditRequestsResponse,
  MobilePositionTheme,
} from '@blindfold-chess/features/mobile-api';
import type { Locale } from '@blindfold-chess/types';
import { type SQL, and, count, desc, eq, not } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import {
  positionEditRequestTextPassedSql,
  positionEditRequests,
  positions,
  profiles,
} from '@/lib/db/schema';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';
import {
  resolvePositionEditRequestForUser,
  submitPositionEditRequestForUser,
} from '@/lib/position-edit-requests/mutations';
import {
  getLinkedChunkIdsForPosition,
  getLinkedThemeIdsForPosition,
} from '@/lib/position-edit-requests/queries';
import type { PositionKind } from '@/lib/positions/kind';
import { getAllAvailableThemes } from '@/lib/themes/queries';
import { UUID_RE, isValidUUID } from '@/lib/validations/uuid';

import { readMobileChunksByIds } from './chunks';
import { nameableMemberSql } from './nameable-member';
import { offeredProblemSql } from './offered-problem';
import { toMobilePlayer } from './player';
import { toMobilePositionTheme } from './position-tags';
import { viewerOpenReportSql } from './viewer-open-report';

/** A problem the app offers a viewer, with what the rules here need of it. */
export type ShownProblem = {
  id: string;
  /** `null` once the author's account was deleted. */
  ownerId: string | null;
  /** The viewer's blocks, read once so that every part of an answer applies the same ones. */
  blockedIds: readonly string[];
};

/**
 * The problem `id` of `kind` when the app offers it to `viewerId`
 * (`offeredProblemSql`: featured, their own, or another member's that passes
 * every rule of a problem's page), else `null`. Suggestions hang off the
 * problem's page, so they are reachable exactly where that page opens.
 */
export async function readShownProblem(
  viewerId: string,
  kind: PositionKind,
  id: string
): Promise<ShownProblem | null> {
  if (!isValidUUID(id)) return null;
  const [rows, blockedIds] = await Promise.all([
    db
      .select({ id: positions.id, ownerId: positions.userId })
      .from(positions)
      .where(offeredProblemSql(kind, id, viewerId))
      .limit(1),
    getBlockedUserIds(viewerId),
  ]);
  const row = rows[0];
  return row ? { ...row, blockedIds } : null;
}

/**
 * SQL: the pending suggestions of `problem` that `viewerId` is listed: for
 * the author, other members' under the module TSDoc's rules; for anyone
 * else, their own. Needs `profiles` left-joined on
 * `presentableProfileJoinOn(positionEditRequests.proposerId)`.
 */
function shownRequestsSql(viewerId: string, problem: ShownProblem): SQL {
  const pendingOfProblem = [
    eq(positionEditRequests.positionId, problem.id),
    eq(positionEditRequests.status, 'pending'),
  ];
  if (problem.ownerId !== viewerId) {
    return and(...pendingOfProblem, eq(positionEditRequests.proposerId, viewerId)) as SQL;
  }
  return and(
    ...pendingOfProblem,
    positionEditRequestTextPassedSql(),
    nameableMemberSql(positionEditRequests.proposerId, problem.blockedIds),
    not(viewerOpenReportSql(viewerId, 'position_edit_request', positionEditRequests.id)),
    not(viewerOpenReportSql(viewerId, 'user', positionEditRequests.proposerId))
  ) as SQL;
}

/**
 * How many pending suggestions `viewerId` would be listed for `problem`: the
 * number on the row of the problem's page that leads to the list.
 */
export async function countShownPositionEditRequests(
  viewerId: string,
  problem: ShownProblem
): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(positionEditRequests)
    .leftJoin(profiles, presentableProfileJoinOn(positionEditRequests.proposerId))
    .where(shownRequestsSql(viewerId, problem));
  return row?.count ?? 0;
}

const requestColumns = {
  id: positionEditRequests.id,
  proposerId: positionEditRequests.proposerId,
  proposedThemeIds: positionEditRequests.proposedThemeIds,
  proposedChunkIds: positionEditRequests.proposedChunkIds,
  comment: positionEditRequests.comment,
  createdAt: positionEditRequests.createdAt,
  username: profiles.username,
  displayName: profiles.displayName,
  checkedAvatarUrl: checkedAvatarUrlOrNull(),
  textPassed: positionEditRequestTextPassedSql(),
};

type RequestRow = {
  id: string;
  proposerId: string | null;
  proposedThemeIds: string[];
  proposedChunkIds: string[];
  comment: string | null;
  createdAt: Date;
  username: string | null;
  displayName: string | null;
  checkedAvatarUrl: string | null;
  textPassed: boolean | null;
};

/** The tags the app can name for a viewer, by id, and the ones the problem has. */
type TagLookup = {
  themes: ReadonlyMap<string, MobilePositionTheme>;
  chunks: ReadonlyMap<string, MobileChunkSummary>;
  linkedThemeIds: ReadonlySet<string>;
  linkedChunkIds: ReadonlySet<string>;
};

/**
 * The suggestion the app is sent for `row`, or `undefined` for another
 * member's that is unchecked or whose proposer cannot be named: the rules
 * are the query's, and this refuses a row a loosened query let through.
 */
export function toMobilePositionEditRequest(
  row: RequestRow,
  viewerId: string,
  tags: TagLookup
): MobilePositionEditRequest | undefined {
  const self = row.proposerId === viewerId;
  // SQL NULL (no verdict yet) is not a pass.
  const checked = row.textPassed === true;
  const proposer = self ? null : toMobilePlayer({ ...row, userId: row.proposerId });
  if (!self && (!checked || proposer === null)) return undefined;

  const themeIdsToAdd = row.proposedThemeIds.filter((id) => !tags.linkedThemeIds.has(id));
  const chunkIdsToAdd = row.proposedChunkIds.filter((id) => !tags.linkedChunkIds.has(id));
  const themes = themeIdsToAdd.flatMap((id) => tags.themes.get(id) ?? []);
  const chunks = chunkIdsToAdd.flatMap((id) => tags.chunks.get(id) ?? []);
  return {
    id: row.id,
    themes,
    chunks,
    hiddenTagCount: themeIdsToAdd.length + chunkIdsToAdd.length - themes.length - chunks.length,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
    proposer,
    self,
    checked,
  };
}

/** The pending suggestions of `problem` that `viewerId` is shown, newest first. */
function readShownRequests(viewerId: string, problem: ShownProblem): Promise<RequestRow[]> {
  return db
    .select(requestColumns)
    .from(positionEditRequests)
    .leftJoin(profiles, presentableProfileJoinOn(positionEditRequests.proposerId))
    .where(shownRequestsSql(viewerId, problem))
    .orderBy(desc(positionEditRequests.createdAt), desc(positionEditRequests.id));
}

/**
 * The suggestions of `problem` for `viewerId`, with the tags the problem has
 * now: other members' pending ones for the problem's author, the viewer's
 * own pending one for anyone else. The caller has read `problem` as one the
 * viewer is offered ({@link readShownProblem}). `locale` is the language of
 * the themes' definitions.
 */
export async function listMobilePositionEditRequests(
  viewerId: string,
  problem: ShownProblem,
  locale: Locale
): Promise<MobilePositionEditRequestsResponse> {
  const [rows, linkedThemeIds, linkedChunkIds, allThemes] = await Promise.all([
    readShownRequests(viewerId, problem),
    getLinkedThemeIdsForPosition(problem.id),
    getLinkedChunkIdsForPosition(problem.id),
    getAllAvailableThemes(locale),
  ]);
  const chunkIds = new Set([...linkedChunkIds, ...rows.flatMap((row) => row.proposedChunkIds)]);
  const chunks = await readMobileChunksByIds(viewerId, [...chunkIds], problem.blockedIds);
  const themes = new Map(allThemes.map((theme) => [theme.id, toMobilePositionTheme(theme)]));
  const tags: TagLookup = {
    themes,
    chunks,
    linkedThemeIds: new Set(linkedThemeIds),
    linkedChunkIds: new Set(linkedChunkIds),
  };
  return {
    owner: problem.ownerId === viewerId,
    currentThemes: linkedThemeIds.flatMap((id) => themes.get(id) ?? []),
    currentChunks: linkedChunkIds.flatMap((id) => chunks.get(id) ?? []),
    requests: rows.flatMap((row) => toMobilePositionEditRequest(row, viewerId, tags) ?? []),
  };
}

/**
 * The most ids one list of a submit may hold. Far above what a form sends:
 * it only bounds the work a hand-made body can ask for before the shared
 * core validates each id.
 */
const MAX_PROPOSED_IDS = 100;

/** The body of a submit, or `null` when it is not of that shape. */
export function readPositionEditRequestSubmit(
  body: unknown
): MobilePositionEditRequestSubmit | null {
  if (typeof body !== 'object' || body === null) return null;
  const { proposedThemeIds, proposedChunkIds, comment } = body as Record<string, unknown>;
  const idList = (value: unknown): value is string[] =>
    Array.isArray(value) &&
    value.length <= MAX_PROPOSED_IDS &&
    value.every((id) => typeof id === 'string');
  if (!idList(proposedThemeIds) || !idList(proposedChunkIds)) return null;
  if (comment !== undefined && comment !== null && typeof comment !== 'string') return null;
  return { proposedThemeIds, proposedChunkIds, comment };
}

/** A refusal as the route answers it: the app's error code and its HTTP status. */
export type PositionEditRequestRefusal = { error: string; status: number };

/** The shared core's error codes, with the status each is sent with. */
const REFUSALS: Record<string, PositionEditRequestRefusal> = {
  invalidTagId: { error: 'invalidTagId', status: 422 },
  invalidTheme: { error: 'invalidTheme', status: 422 },
  invalidChunk: { error: 'invalidChunk', status: 422 },
  nothingToAdd: { error: 'nothingToAdd', status: 422 },
  commentTooLong: { error: 'commentTooLong', status: 422 },
  ownerCannotPropose: { error: 'ownerCannotPropose', status: 403 },
  alreadyHasPending: { error: 'alreadyHasPending', status: 409 },
  alreadyResolved: { error: 'alreadyResolved', status: 409 },
  [TERMS_ACCEPTANCE_REQUIRED_ERROR]: { error: 'termsAcceptanceRequired', status: 403 },
  [MODERATION_BLOCKED_ERROR]: { error: 'blocked', status: 403 },
};

/**
 * Any other code (the problem or the suggestion gone, someone else's
 * suggestion): one answer, so the app cannot learn that a suggestion it was
 * not shown exists.
 */
const NOT_FOUND: PositionEditRequestRefusal = { error: 'notFound', status: 404 };

function toRefusal(code: string): PositionEditRequestRefusal {
  return REFUSALS[code] ?? NOT_FOUND;
}

/**
 * Sends `userId`'s suggestion for `problem` through the web's own core, so
 * the terms, the block between the two members, the one-pending rule, the
 * tags' validation and the author's notification are the web's. The caller
 * has authenticated the member (not suspended, with a profile), charged
 * `RATE_LIMITS.submitPositionEditRequest` and read `problem` as one the
 * member is offered.
 */
export async function submitMobilePositionEditRequest(
  userId: string,
  problem: ShownProblem,
  body: MobilePositionEditRequestSubmit
): Promise<{ id: string } | PositionEditRequestRefusal> {
  const result = await submitPositionEditRequestForUser(userId, {
    positionId: problem.id,
    payload: body,
  });
  return 'error' in result ? toRefusal(result.error) : { id: result.id };
}

/**
 * Accepts, rejects or withdraws the suggestion `requestId` of `problem` as
 * `userId`, through the web's own core. `notFound` unless the suggestion is
 * one the list sends this member, so the author cannot act on one the app
 * hides from them (unchecked, from a member they blocked or reported), and a
 * suggestion for another problem cannot be reached through this one's URL.
 * The caller has authenticated the member and charged
 * `RATE_LIMITS.resolvePositionEditRequest`.
 */
export async function resolveMobilePositionEditRequest(
  userId: string,
  problem: ShownProblem,
  requestId: string,
  action: MobilePositionEditRequestAction
): Promise<{ success: true } | PositionEditRequestRefusal> {
  if (!UUID_RE.test(requestId)) return NOT_FOUND;
  const shown = await readShownRequests(userId, problem);
  if (!shown.some((row) => row.id === requestId)) return NOT_FOUND;
  const result = await resolvePositionEditRequestForUser(userId, { requestId, action });
  return 'error' in result ? toRefusal(result.error) : { success: true };
}
