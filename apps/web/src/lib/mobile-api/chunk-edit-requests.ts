/**
 * Chunk Edit Requests for the App (アプリ向けチャンクの修正提案) — the
 * suggestions members send for a chunk that still takes them
 * (`GET` / `POST /api/mobile/v1/chunks/[slug]/edit-requests`, and
 * `POST …/edit-requests/[id]/accept|reject|withdraw`).
 *
 * @description
 * A request's proposed title, proposed description and reason are text a
 * member wrote. The web lists a chunk's requests to every visitor; the app
 * shows another member's request to one person only, **the chunk's author**,
 * who is the one it is addressed to and the one who acts on it. Everyone
 * else is sent their own request and nothing of anyone else's, not even how
 * many there are.
 *
 * The author is sent a request only when all of these hold:
 *
 * - **(a) Its text passed the text check** (`chunkEditRequestTextPassedSql`).
 * - **(b) Its proposer can be named**: an account, a public profile with a
 *   username, no suspension.
 * - **(c) The author and the proposer are not in a block relationship.**
 * - **(d) The author has no open report on the proposer.**
 *
 * The proposer's own request is exempt from (a), with `checked` its real
 * verdict.
 *
 * @design A request is reported as its proposer
 * `chunk_edit_request` is not a report target (`REPORT_TARGET_TYPES`): a
 * target needs a moderator's action that removes it and a snapshot of it,
 * and a request has neither. So the "⋯" on a request reports the member who
 * sent it (target type `user`) and blocks that member. Rule (d) is what
 * makes the report take the request off the author's screen and keep it
 * off: a report on the member hides every request of theirs from the
 * reporter, the way a report on a comment hides the comment. What the
 * moderators do not get is the request's text as evidence; they read it in
 * the review queue of flagged texts or in the database, and act by banning
 * the member (the table in `docs/moderation-runbook.md`).
 *
 * @design Acting on a request needs it shown
 * Accept and reject go through {@link resolveMobileChunkEditRequest}, which
 * answers `notFound` for a request the list would not send the author, so
 * the routes cannot be used to act on, or to detect, a request the app hid.
 */
import type {
  MobileChunkEditRequest,
  MobileChunkEditRequestAction,
  MobileChunkEditRequestSubmit,
  MobileChunkEditRequestsResponse,
} from '@blindfold-chess/features/mobile-api';
import { type SQL, and, count, desc, eq, not } from 'drizzle-orm';
import 'server-only';

import {
  resolveEditRequestForUser,
  submitEditRequestForUser,
} from '@/lib/chunk-edit-requests/mutations';
import { db } from '@/lib/db';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import { chunkEditRequestTextPassedSql, chunkEditRequests, profiles } from '@/lib/db/schema';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';
import { UUID_RE } from '@/lib/validations/uuid';

import type { ShownChunk } from './chunks';
import { nameableMemberSql } from './nameable-member';
import { toMobilePlayer } from './player';
import { viewerOpenReportSql } from './viewer-open-report';

/**
 * SQL: a pending request of the chunk `chunkId` that its author `ownerId`
 * may be shown, by the module TSDoc's rules. Needs `profiles` left-joined on
 * `presentableProfileJoinOn(chunkEditRequests.proposerId)`.
 */
function shownToOwnerSql(ownerId: string, chunkId: string, blockedIds: readonly string[]): SQL {
  return and(
    eq(chunkEditRequests.chunkId, chunkId),
    eq(chunkEditRequests.status, 'pending'),
    chunkEditRequestTextPassedSql(),
    nameableMemberSql(chunkEditRequests.proposerId, blockedIds),
    not(viewerOpenReportSql(ownerId, 'user', chunkEditRequests.proposerId))
  ) as SQL;
}

/** How many pending requests the chunk's author `ownerId` would be listed. */
export async function countShownPendingEditRequests(
  ownerId: string,
  chunkId: string,
  blockedIds: readonly string[]
): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(chunkEditRequests)
    .leftJoin(profiles, presentableProfileJoinOn(chunkEditRequests.proposerId))
    .where(shownToOwnerSql(ownerId, chunkId, blockedIds));
  return row?.count ?? 0;
}

const requestColumns = {
  id: chunkEditRequests.id,
  proposerId: chunkEditRequests.proposerId,
  proposedTitle: chunkEditRequests.proposedTitle,
  proposedDescription: chunkEditRequests.proposedDescription,
  comment: chunkEditRequests.comment,
  createdAt: chunkEditRequests.createdAt,
  username: profiles.username,
  displayName: profiles.displayName,
  checkedAvatarUrl: checkedAvatarUrlOrNull(),
  textPassed: chunkEditRequestTextPassedSql(),
};

type RequestRow = {
  id: string;
  proposerId: string | null;
  proposedTitle: string | null;
  proposedDescription: string | null;
  comment: string | null;
  createdAt: Date;
  username: string | null;
  displayName: string | null;
  checkedAvatarUrl: string | null;
  textPassed: boolean | null;
};

/**
 * The request the app is sent for `row`, or `undefined` for another
 * member's that is unchecked or whose proposer cannot be named: the rules
 * are the query's, and this refuses a row a loosened query let through.
 */
export function toMobileChunkEditRequest(
  row: RequestRow,
  viewerId: string
): MobileChunkEditRequest | undefined {
  const self = row.proposerId === viewerId;
  // SQL NULL (no verdict yet) is not a pass.
  const checked = row.textPassed === true;
  const proposer = self ? null : toMobilePlayer({ ...row, userId: row.proposerId });
  if (!self && (!checked || proposer === null)) return undefined;
  return {
    id: row.id,
    proposedTitle: row.proposedTitle,
    proposedDescription: row.proposedDescription,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
    proposer,
    self,
    checked,
  };
}

/** The pending requests of `chunk` that `viewerId` is shown, newest first. */
async function readShownRequests(viewerId: string, chunk: ShownChunk): Promise<RequestRow[]> {
  const owner = chunk.row.authorId === viewerId;
  return db
    .select(requestColumns)
    .from(chunkEditRequests)
    .leftJoin(profiles, presentableProfileJoinOn(chunkEditRequests.proposerId))
    .where(
      owner
        ? shownToOwnerSql(viewerId, chunk.row.id, chunk.blockedIds)
        : and(
            eq(chunkEditRequests.chunkId, chunk.row.id),
            eq(chunkEditRequests.status, 'pending'),
            eq(chunkEditRequests.proposerId, viewerId)
          )
    )
    .orderBy(desc(chunkEditRequests.createdAt), desc(chunkEditRequests.id));
}

/**
 * The edit requests of `chunk` for `viewerId`: other members' pending ones
 * for the chunk's author, the viewer's own pending one for anyone else. The
 * caller has read `chunk` as one the viewer may be shown (`readShownChunk`).
 */
export async function listMobileChunkEditRequests(
  viewerId: string,
  chunk: ShownChunk
): Promise<MobileChunkEditRequestsResponse> {
  const rows = await readShownRequests(viewerId, chunk);
  return {
    owner: chunk.row.authorId === viewerId,
    requests: rows.flatMap((row) => toMobileChunkEditRequest(row, viewerId) ?? []),
  };
}

/** The body of a submit, or `null` when it is not of that shape. */
export function readEditRequestSubmit(body: unknown): MobileChunkEditRequestSubmit | null {
  if (typeof body !== 'object' || body === null) return null;
  const { proposedTitle, proposedDescription, comment } = body as Record<string, unknown>;
  const optionalText = (value: unknown) =>
    value === undefined || value === null || typeof value === 'string';
  if (
    !optionalText(proposedTitle) ||
    !optionalText(proposedDescription) ||
    !optionalText(comment)
  ) {
    return null;
  }
  return {
    proposedTitle: proposedTitle as string | null | undefined,
    proposedDescription: proposedDescription as string | null | undefined,
    comment: comment as string | null | undefined,
  };
}

/** A refusal as the route answers it: the app's error code and its HTTP status. */
export type EditRequestRefusal = { error: string; status: number };

/** The shared core's error codes, with the status each is sent with. */
const REFUSALS: Record<string, EditRequestRefusal> = {
  titleTooLong: { error: 'titleTooLong', status: 422 },
  titleUnchanged: { error: 'titleUnchanged', status: 422 },
  descriptionTooLong: { error: 'descriptionTooLong', status: 422 },
  descriptionUnchanged: { error: 'descriptionUnchanged', status: 422 },
  nothingProposed: { error: 'nothingProposed', status: 422 },
  commentTooLong: { error: 'commentTooLong', status: 422 },
  ownerCannotPropose: { error: 'ownerCannotPropose', status: 403 },
  chunkNotDraft: { error: 'chunkNotDraft', status: 409 },
  alreadyHasPending: { error: 'alreadyHasPending', status: 409 },
  alreadyResolved: { error: 'alreadyResolved', status: 409 },
  [TERMS_ACCEPTANCE_REQUIRED_ERROR]: { error: 'termsAcceptanceRequired', status: 403 },
  [MODERATION_BLOCKED_ERROR]: { error: 'blocked', status: 403 },
};

/**
 * Any other code (the chunk or the request gone, someone else's request):
 * one answer, so the app cannot learn that a request it was not shown
 * exists.
 */
const NOT_FOUND: EditRequestRefusal = { error: 'notFound', status: 404 };

export function toEditRequestRefusal(code: string): EditRequestRefusal {
  return REFUSALS[code] ?? NOT_FOUND;
}

/**
 * Sends `userId`'s edit request for `chunk` through the web's own core, so
 * the terms, the block between the two members, the one-pending rule and
 * the author's notification are the web's. The caller has authenticated the
 * member (not suspended, with a profile), charged
 * `RATE_LIMITS.submitChunkEditRequest` and read `chunk` as one the member
 * may be shown.
 */
export async function submitMobileChunkEditRequest(
  userId: string,
  chunk: ShownChunk,
  body: MobileChunkEditRequestSubmit
): Promise<{ id: string } | EditRequestRefusal> {
  const result = await submitEditRequestForUser(userId, { chunkId: chunk.row.id, payload: body });
  return 'error' in result ? toEditRequestRefusal(result.error) : { id: result.id };
}

/**
 * Accepts, rejects or withdraws the request `requestId` of `chunk` as
 * `userId`, through the web's own core. `notFound` unless the request is one
 * the list sends this member, so the author cannot act on a request the app
 * hides from them (unchecked, from a member they blocked or reported), and a
 * request of another chunk cannot be reached through this one's URL. The
 * caller has authenticated the member and charged
 * `RATE_LIMITS.resolveChunkEditRequest`.
 */
export async function resolveMobileChunkEditRequest(
  userId: string,
  chunk: ShownChunk,
  requestId: string,
  action: MobileChunkEditRequestAction
): Promise<{ success: true } | EditRequestRefusal> {
  if (!UUID_RE.test(requestId)) return NOT_FOUND;
  const shown = await readShownRequests(userId, chunk);
  if (!shown.some((row) => row.id === requestId)) return NOT_FOUND;
  const result = await resolveEditRequestForUser(userId, { requestId, action });
  return 'error' in result ? toEditRequestRefusal(result.error) : { success: true };
}
