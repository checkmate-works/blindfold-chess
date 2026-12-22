'use server';

import { expireLeaderboards } from '@/lib/cache-expire';
import { TextCheckFailure } from '@/lib/content/text-check-queue';
import { db } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { markFlaggedContentPassed } from '@/lib/moderation/flagged-content/allow';
import type { FlaggedContentKind } from '@/lib/moderation/flagged-content/kinds';
import { FLAGGED_CONTENT_KINDS } from '@/lib/moderation/flagged-content/kinds';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The audit log's name for what an item of each kind is; an avatar and a bio belong to a user. */
const AUDIT_TARGET_TYPES = {
  avatar: 'user',
  bio: 'user',
  post: 'topic_post',
  game: 'game',
  game_comment: 'game_comment',
} as const satisfies Record<FlaggedContentKind, string>;

/**
 * Allow one item the automated checks flagged by mistake, with a required
 * reason, recorded as `allow_flagged_content`.
 *
 * @design The verdict itself becomes `passed`
 * A person's decision outranks the classifier's, so it replaces the verdict.
 * Everything that reads verdicts then follows without knowing about this
 * action: the item leaves the review queue, the flagged counts drop, and the
 * app shows it. What the verdict is bound to (the text's hash, the avatar's
 * URL) stays, so an edit still returns the content to unchecked and it is
 * judged again; the stored reasons are erased, as for any `passed` verdict,
 * and survive in the audit row.
 *
 * Marking the item "reviewed" and leaving it `flagged` was rejected: the app
 * would go on hiding it, leaving a wrongly flagged member with no remedy, and
 * every table would need another column.
 *
 * @param version - `FlaggedContentItem.version` of the item as the moderator
 *   saw it. An item edited, removed or decided since is
 *   `flaggedContentChanged`, and nothing is written.
 */
export async function allowFlaggedContent({
  kind,
  id,
  version,
  reason,
}: {
  kind: FlaggedContentKind;
  id: string;
  version: string;
  reason: string;
}): Promise<
  AdminActionResult<'unauthorized' | 'reasonRequired' | 'reasonTooLong' | 'flaggedContentChanged'>
> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  const reasonResult = validateModerationReason(reason);
  if ('error' in reasonResult) {
    return reasonResult;
  }

  // The arguments come from a request, whatever their types say.
  if (!FLAGGED_CONTENT_KINDS.includes(kind) || !UUID.test(id)) {
    return { error: 'flaggedContentChanged' };
  }

  const ipAddress = await getClientIp();

  let allowed: boolean;
  try {
    allowed = await db.transaction(async (tx) => {
      const content = await markFlaggedContentPassed(tx, { kind, id, version });
      if (!content) return false;

      await logModerationAction(tx, {
        actorId: auth.userId,
        action: 'allow_flagged_content',
        targetType: AUDIT_TARGET_TYPES[kind],
        targetId: id,
        reason: reasonResult.trimmed,
        metadata: {
          kind,
          reasons: content.reasons,
          authorId: content.authorId,
          ...(kind === 'avatar' ? { avatarUrl: content.imageUrl } : { text: content.text }),
        },
        ipAddress,
      });
      return true;
    });
  } catch (error) {
    // A failed query's message quotes its parameters, which here include the
    // member's text; an uncaught error is reported to Sentry, so only its
    // kind and the row's id may leave.
    throw new TextCheckFailure(error, id);
  }

  if (!allowed) {
    return { error: 'flaggedContentChanged' };
  }

  // As after the avatar check passes one: a pass adds the avatar to the app's
  // leaderboard, which is served from a cache shared by every viewer.
  if (kind === 'avatar') expireLeaderboards();

  return { success: true };
}
