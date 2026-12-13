import type {
  PositionDraftKind,
  PositionDraftPayload,
  PositionDraftReferenceReport,
} from '@blindfold-chess/features/position-draft';
import 'server-only';

import {
  POSITION_FORK_SOURCE_TYPES,
  PUZZLE_FORK_SOURCE_TYPES,
  validateForkSource,
} from '@/lib/positions/fork';
import { filterLiveTagIds } from '@/lib/positions/tag-validation';

/**
 * Check what a draft points at — its theme and chunk tags and the position it
 * was forked from — against the database as it is now, since any of them may
 * have been deleted after the draft was saved.
 *
 * Tags that are no longer live are removed from the returned payload and
 * listed in the report, so the editor shows the member which tags went away.
 * This is done on read because the alternative misleads: a preview that
 * quietly leaves out a missing tag while the submit still sends its id makes
 * the whole publish fail with no visible cause. Publishing re-checks and
 * refuses a draft whose tags changed since it was loaded (`draftTagsChanged`)
 * rather than dropping them silently.
 *
 * `forkedFromId` stays in the payload whatever its state; the report only says
 * whether the source can still be forked (`'unavailable'` for every reason —
 * deleted, forks disabled, not a valid id). A draft whose fork source is
 * unavailable cannot be published, and there is deliberately no way to drop
 * the fork and publish anyway: that would let someone else's copied problem
 * go out as an original.
 */
export async function resolvePositionDraftReferences(
  userId: string,
  kind: PositionDraftKind,
  payload: PositionDraftPayload
): Promise<{ payload: PositionDraftPayload; report: PositionDraftReferenceReport }> {
  const live = await filterLiveTagIds({ themeIds: payload.themeIds, chunkIds: payload.chunkIds });
  const liveThemeIds = new Set(live.themeIds);
  const liveChunkIds = new Set(live.chunkIds);
  const droppedThemeIds = unique(payload.themeIds.filter((id) => !liveThemeIds.has(id)));
  const droppedChunkIds = unique(payload.chunkIds.filter((id) => !liveChunkIds.has(id)));

  let forkSource: PositionDraftReferenceReport['forkSource'] = 'none';
  if (payload.forkedFromId !== null) {
    const check = await validateForkSource({
      forkedFromId: payload.forkedFromId,
      currentUserId: userId,
      sourceTypes: kind === 'puzzle' ? PUZZLE_FORK_SOURCE_TYPES : POSITION_FORK_SOURCE_TYPES,
    });
    forkSource = check.ok ? 'ok' : 'unavailable';
  }

  return {
    payload: { ...payload, themeIds: live.themeIds, chunkIds: live.chunkIds },
    report: { droppedThemeIds, droppedChunkIds, forkSource },
  };
}

function unique(ids: string[]): string[] {
  return Array.from(new Set(ids));
}
