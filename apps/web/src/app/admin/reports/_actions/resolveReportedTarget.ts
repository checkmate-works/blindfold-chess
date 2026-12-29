'use server';

import { removeMemberArticleByModerator } from '@/lib/articles/member-article-mutations';
import { withReportResolutionClaim } from '@/lib/moderation/reports/resolution-claim';
import type { ReportResolution } from '@/lib/moderation/reports/resolve';
import {
  getLivePositionType,
  getOpenReportSummary,
  recordReportResolution,
} from '@/lib/moderation/reports/resolve';
import { loadReportTargetForAdmin } from '@/lib/moderation/reports/targets';
import type { ReportTargetType } from '@/lib/moderation/reports/types';
import { isReportTargetType } from '@/lib/moderation/reports/types';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';
import { handleAdminActionError } from '@/lib/server-action-error';
import { isValidUUID } from '@/lib/validations/uuid';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';
import { deleteChunk } from '../../chunks/_actions/deleteChunk';
import { deletePosition } from '../../positions/memory/_actions/deletePosition';
import { deletePuzzle } from '../../positions/puzzle/_actions/deletePuzzle';
import { banUser } from '../../users/_actions/banUser';
import { deletePostAdmin } from '../../users/_actions/deletePostAdmin';
import { deleteGameAdmin } from './deleteGameAdmin';
import { deleteGameCommentAdmin } from './deleteGameCommentAdmin';
import { removeChunkEditRequestAdmin } from './removeChunkEditRequestAdmin';
import { removePositionEditRequestAdmin } from './removePositionEditRequestAdmin';
import { resetProfileContentAdmin } from './resetProfileContentAdmin';

/**
 * Resolve the reviewed open reports on one target (通報の解決), applying the remedy
 * the moderator chose:
 *
 * - `remove`: soft-delete the content through the admin removal that already
 *   exists for its type (for a `game`, taking the published game down, which
 *   is what removes its reported title and description; for a member
 *   `article`, a `chunk_edit_request` or a `position_edit_request`, setting its status to `removed`).
 *   Not for `user`.
 * - `reset_profile`: clear a reported profile's public fields. `user` only.
 * - `ban`: ban the content's author, or the reported user.
 * - `handled`: remove nothing and close as actioned; for content the author
 *   already deleted, or that a moderator dealt with on another screen.
 * - `dismiss`: nothing was wrong; the reports are closed as dismissed.
 *
 * `remove` and `reset_profile` can also ban the author afterwards
 * (`alsoBanAuthor`). The reports are closed only once the remedy succeeded,
 * so a failed remedy leaves them in the queue.
 *
 * Removal is the existing soft delete. There is no separate "hidden" state:
 * every read path and the RLS policies already exclude soft-deleted rows,
 * and a new visibility state would add a predicate to every query.
 *
 * Nobody is notified: not the reported member, not the author of removed
 * content. That matches the other admin removals, and a notice could help
 * the author work out who reported them.
 *
 * The remedy and the closing of the reports are separate transactions: the
 * remedies are the existing admin actions, called as they are (each with its
 * own `requireAdmin`, transaction, audit row and revalidation), so the
 * closing cannot join their transaction. A failure in between is reported
 * and left recoverable instead of rolled back. `removedButReportsNotClosed`
 * leaves the content dealt with and its reports open; running the same
 * resolution again, or "Mark handled", closes them. `resolvedButBanFailed`
 * leaves the reports closed and the author not banned; banning from the
 * user page finishes it.
 */
export async function resolveReportedTarget(input: {
  reportIds: string[];
  expectedContentHash: string | null;
  targetType: string;
  targetId: string;
  resolution: ReportResolution;
  alsoBanAuthor?: boolean;
  reason: string;
}): Promise<
  AdminActionResult<
    | 'unauthorized'
    | 'reasonRequired'
    | 'reasonTooLong'
    | 'invalidReportTarget'
    | 'invalidResolution'
    | 'reportResolutionBusy'
    | 'reportReviewChanged'
    | 'noOpenReports'
    | 'removalFailed'
    | 'avatarNotCleared'
    | 'cannotBanSelf'
    | 'failedToBan'
    | 'failedToCloseReports'
    | 'removedButReportsNotClosed'
    | 'resolvedButBanFailed'
    | 'bannedButSubscriptionNotCanceled'
  >
> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  const reasonResult = validateModerationReason(input.reason);
  if ('error' in reasonResult) {
    return reasonResult;
  }
  const reason = reasonResult.trimmed;

  const { targetType, targetId, resolution } = input;
  if (!isReportTargetType(targetType) || !isValidUUID(targetId)) {
    return { error: 'invalidReportTarget' } as const;
  }

  if (
    !['remove', 'reset_profile', 'ban', 'handled', 'dismiss'].includes(resolution) ||
    !Array.isArray(input.reportIds) ||
    input.reportIds.length === 0 ||
    !input.reportIds.every((id) => typeof id === 'string' && isValidUUID(id)) ||
    !(
      input.expectedContentHash === null ||
      (typeof input.expectedContentHash === 'string' &&
        /^[a-f0-9]{64}$/.test(input.expectedContentHash))
    )
  ) {
    return { error: 'invalidResolution' } as const;
  }
  return withReportResolutionClaim(`${targetType}:${targetId.toLowerCase()}`, async () => {
    const { hasOpenReports, authorId, reportIds } = await getOpenReportSummary(
      targetType,
      targetId
    );
    if (!hasOpenReports) {
      return { error: 'noOpenReports' } as const;
    }

    const reviewed = new Set(input.reportIds);
    if (reviewed.size !== reportIds.length || reportIds.some((id) => !reviewed.has(id))) {
      return { error: 'reportReviewChanged' } as const;
    }
    const current = await loadReportTargetForAdmin(targetType, targetId);
    if ((current?.contentHash ?? null) !== input.expectedContentHash) {
      return { error: 'reportReviewChanged' } as const;
    }

    // A `user` report's target is the user. For content it is the author the
    // reports recorded, since the content itself may already be gone.
    const banTargetId = targetType === 'user' ? targetId : authorId;

    // Checked before anything changes, so a wrong button changes nothing.
    if (
      (resolution === 'remove' && targetType === 'user') ||
      (resolution === 'reset_profile' && targetType !== 'user') ||
      (resolution === 'ban' && !banTargetId)
    ) {
      return { error: 'invalidResolution' } as const;
    }

    // Read before the remedy: a member article's removal writes its own audit
    // row, which records the address the same way the report closing does.
    const ipAddress = await getClientIp();

    let subscriptionWarning = false;
    if (resolution === 'remove' && targetType !== 'user') {
      const removed = await removeContent(targetType, targetId, reason, {
        actorId: auth.userId,
        ipAddress,
      });
      if (removed !== 'removed') return { error: removed };
    } else if (resolution === 'reset_profile') {
      const reset = await resetProfileContentAdmin(targetId, reason);
      if ('error' in reset) {
        // `avatarNotCleared` passes through with the reports still open: the
        // fields are reset, and running the reset again retries the avatar.
        if (reset.error === 'profileNotFound') return { error: 'removalFailed' } as const;
        return { error: reset.error };
      }
    } else if (resolution === 'ban' && banTargetId) {
      const banned = await banUser(banTargetId, reason);
      if ('error' in banned) {
        // The ban itself stands when only the subscription cancellation failed,
        // so the reports are closed and the warning returned afterwards.
        if (banned.error !== 'bannedButSubscriptionNotCanceled') return banned;
        subscriptionWarning = true;
      }
    }

    const remedyApplied =
      resolution === 'remove' || resolution === 'reset_profile' || resolution === 'ban';

    try {
      const closedIds = await recordReportResolution({
        reportIds: input.reportIds,
        targetType,
        targetId,
        resolution,
        actorId: auth.userId,
        reason,
        ipAddress,
      });
      // Another moderator closed them meanwhile. After a remedy that is fine:
      // the content is dealt with and nothing is left open. Without one, this
      // call resolved nothing and should not claim to have.
      if (closedIds.length === 0 && !remedyApplied) {
        return { error: 'noOpenReports' } as const;
      }
    } catch (error) {
      return handleAdminActionError(
        error,
        `[resolveReportedTarget] close reports after ${resolution} of ${targetType} ${targetId}`,
        remedyApplied ? 'removedButReportsNotClosed' : 'failedToCloseReports'
      );
    }

    if (subscriptionWarning) {
      return { error: 'bannedButSubscriptionNotCanceled' } as const;
    }

    if (
      (resolution === 'remove' || resolution === 'reset_profile') &&
      input.alsoBanAuthor === true &&
      banTargetId
    ) {
      const banned = await banUser(banTargetId, reason);
      if ('error' in banned) {
        if (banned.error === 'bannedButSubscriptionNotCanceled') return banned;
        // `banUser` reports its own unexpected failures; this records that a
        // resolution was left half done, and which.
        return handleAdminActionError(
          new Error(`banUser returned ${banned.error}`),
          `[resolveReportedTarget] ban after ${resolution} of ${targetType} ${targetId}`,
          'resolvedButBanFailed'
        );
      }
    }

    return { success: true } as const;
  });
}

/**
 * Remove the content through its type's existing admin action.
 *
 * `deleteChunk`, `deletePosition` and `deletePuzzle` answer with English
 * sentences rather than codes, so every failure becomes `removalFailed`.
 *
 * A member `article` has no admin action of its own to reuse: it is taken
 * down by `removeMemberArticleByModerator`, which sets its status to
 * `removed`, writes the `remove_article` audit row and expires the public
 * page. That function trusts its caller to have checked the admin and the
 * reason, which this action did above, and needs the actor and address for
 * the audit row. `notFound` (already removed, deleted by its author, or not a
 * member article) becomes `removalFailed`, leaving the reports open for "Mark
 * handled".
 */
async function removeContent(
  targetType: Exclude<ReportTargetType, 'user'>,
  targetId: string,
  reason: string,
  audit: { actorId: string; ipAddress: string | null }
): Promise<'removed' | 'removalFailed' | 'invalidResolution'> {
  const outcome = (result: { success: true } | { error: string }) =>
    'success' in result ? ('removed' as const) : ('removalFailed' as const);

  switch (targetType) {
    case 'topic_post':
      return outcome(await deletePostAdmin(targetId, reason));
    case 'game_comment':
      return outcome(await deleteGameCommentAdmin(targetId, reason));
    case 'game':
      return outcome(await deleteGameAdmin(targetId, reason));
    case 'article': {
      const removed = await removeMemberArticleByModerator({
        articleId: targetId,
        actorId: audit.actorId,
        reason,
        ipAddress: audit.ipAddress,
      });
      return removed.ok ? 'removed' : 'removalFailed';
    }
    case 'chunk_edit_request':
      return outcome(await removeChunkEditRequestAdmin(targetId, reason));
    case 'position_edit_request':
      return outcome(await removePositionEditRequestAdmin(targetId, reason));
    case 'chunk':
      return outcome(await deleteChunk(targetId));
    case 'position': {
      // Memory and puzzle positions have separate admin lists and deletes,
      // told apart by `positions.type` as those lists filter on it.
      const type = await getLivePositionType(targetId);
      if (type === null) return 'removalFailed';
      if (type === 'memory') return outcome(await deletePosition(targetId));
      if (type === 'puzzle') return outcome(await deletePuzzle(targetId));
      return 'invalidResolution';
    }
  }
}
