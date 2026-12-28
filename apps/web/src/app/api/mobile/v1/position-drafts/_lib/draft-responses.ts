import type { NextResponse } from 'next/server';

import type {
  MobilePositionDraft,
  MobilePositionDraftConflict,
} from '@blindfold-chess/features/mobile-api';
import {
  POSITION_DRAFT_PAYLOAD_VERSION,
  readPositionDraftPayload,
} from '@blindfold-chess/features/position-draft';
import 'server-only';

import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { mobileError, mobileJson } from '@/lib/mobile-api/response';
import { resolvePositionDraftReferences } from '@/lib/position-drafts/references';
import type { PositionDraftRow } from '@/lib/position-drafts/store';

/**
 * A stored draft as the mobile API sends it, both from `GET
 * /position-drafts/[id]` and as the `current` of a conflict, so the app reads
 * the two with one parser.
 *
 * A row this server can read goes out migrated to the current payload shape
 * (hence `payloadVersion` is the current version, not the stored one), with
 * tags that are no longer live removed and `references` saying what was
 * removed and whether the fork source still works. A row it cannot read —
 * written by a newer build, or malformed — goes out as stored, with its own
 * `payloadVersion` and `references: null`: the app then lists it as a draft
 * it cannot open (or opens it, if the app is newer than this server) rather
 * than the draft vanishing behind a 404.
 */
export async function toMobilePositionDraft(
  userId: string,
  row: PositionDraftRow
): Promise<MobilePositionDraft> {
  const base = { id: row.id, kind: row.kind, revision: row.revision };
  const updatedAt = row.updatedAt.toISOString();
  const read = readPositionDraftPayload(row.kind, row.payload);
  if (read.status === 'unreadable') {
    return {
      ...base,
      payloadVersion: row.payloadVersion,
      payload: row.payload,
      updatedAt,
      references: null,
    };
  }
  const resolved = await resolvePositionDraftReferences(userId, row.kind, read.payload);
  return {
    ...base,
    payloadVersion: POSITION_DRAFT_PAYLOAD_VERSION,
    payload: resolved.payload,
    updatedAt,
    references: resolved.report,
  };
}

/**
 * 409 `draftConflict` with the server's copy of the draft.
 *
 * Drafts use optimistic locking on an integer `revision`: a save or publish
 * names the revision its edit started from, and a mismatch means another
 * device (or tab) saved in between. The current row is sent back so the user
 * can choose which version to keep; overwriting it (last write wins) would
 * silently discard the other device's work. The lock is an integer rather
 * than `updated_at` because Postgres stores microseconds and a JS `Date`
 * milliseconds, so a timestamp sent back by the client never compares equal.
 */
export async function draftConflictResponse(
  userId: string,
  current: PositionDraftRow
): Promise<NextResponse> {
  const body = {
    error: 'draftConflict',
    current: await toMobilePositionDraft(userId, current),
  } satisfies MobilePositionDraftConflict;
  return mobileJson(body, { status: 409 });
}

/**
 * The status for a draft error other than `draftConflict`, which carries a
 * body of its own (`draftConflictResponse`). The error string goes out as is.
 *
 * - 404 `notFound` — also another member's draft and an id that is not a
 *   UUID, so a draft's existence is never revealed to anyone but its author.
 * - 409 `draftNewerVersion` (stored by a newer app; saving over it would lose
 *   fields this build does not know), `draftLimitReached` and `draftExists`
 *   (a create sent again whose first answer was lost).
 * - 400 `draftInvalid` / `draftVersionUnsupported`, 413 `draftTooLarge`.
 * - 403 `profileRequired` and the terms-acceptance error.
 * - 422 for everything else: on publish, `draftUnreadable`,
 *   `draftTagsChanged`, `fork_source_*` and the field validation errors of
 *   the creation core, all of which the app shows rather than retries.
 */
export function draftErrorResponse(error: string): NextResponse {
  return mobileError(error, draftErrorStatus(error));
}

function draftErrorStatus(error: string): number {
  switch (error) {
    case 'notFound':
      return 404;
    case 'draftNewerVersion':
    case 'draftLimitReached':
    case 'draftExists':
      return 409;
    case 'draftInvalid':
    case 'draftVersionUnsupported':
      return 400;
    case 'draftTooLarge':
      return 413;
    case 'profileRequired':
    case TERMS_ACCEPTANCE_REQUIRED_ERROR:
      return 403;
    default:
      return 422;
  }
}
