import {
  type PositionDraftKind,
  type PositionDraftPayload,
  type PositionDraftReferenceReport,
  type PositionDraftUnreadableReason,
  readPositionDraftPayload,
} from '@blindfold-chess/features/position-draft';
import 'server-only';

import { resolvePositionDraftReferences } from './references';
import { getPositionDraftForUser } from './store';

/** What an editor opening a saved draft starts from. */
export type PositionDraftSeed = {
  id: string;
  revision: number;
  /** ISO 8601. */
  updatedAt: string;
  /** The stored payload, migrated to the current shape, with tags that are no longer live removed. */
  payload: PositionDraftPayload;
  /** What was removed from the payload, and whether the fork source can still be used. */
  references: PositionDraftReferenceReport;
};

/**
 * Load the member's draft `id` for the editor of `kind`.
 *
 * A missing draft, another member's, and one of the other kind all answer
 * `notFound`. A draft this build cannot read (written by a newer app, or
 * malformed) answers `unreadable` with the reason so the page can say so; it
 * is never deleted or overwritten for it.
 *
 * Nothing is written back: until the editor saves the draft without the tags
 * the reference check removed, the row still has them and cannot be published
 * (`draftTagsChanged`). The editor therefore saves it as soon as it opens.
 */
export async function loadPositionDraftSeed(
  userId: string,
  kind: PositionDraftKind,
  id: string
): Promise<
  | { status: 'ok'; seed: PositionDraftSeed }
  | { status: 'unreadable'; id: string; reason: PositionDraftUnreadableReason }
  | { status: 'notFound' }
> {
  const row = await getPositionDraftForUser(userId, id);
  if (!row || row.kind !== kind) {
    return { status: 'notFound' };
  }
  const read = readPositionDraftPayload(row.kind, row.payload);
  if (read.status === 'unreadable') {
    return { status: 'unreadable', id: row.id, reason: read.reason };
  }
  const resolved = await resolvePositionDraftReferences(userId, row.kind, read.payload);
  return {
    status: 'ok',
    seed: {
      id: row.id,
      revision: row.revision,
      updatedAt: row.updatedAt.toISOString(),
      payload: resolved.payload,
      references: resolved.report,
    },
  };
}
