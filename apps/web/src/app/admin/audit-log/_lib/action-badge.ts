import type { AdminBadgeVariant } from '@/app/admin/_components/AdminBadge';

import type { ModerationActionType } from '@/lib/moderation/audit';

/**
 * The badge colour of each moderation action in the audit log table.
 *
 * A `Record` keyed by the action union, not a `switch` over a string with a
 * `default`, so adding an action to {@link ModerationActionType} is a compile
 * error here until someone decides how it is drawn. As a `switch` the table
 * drifted without anyone choosing it: `grant_rank` and `delete_chunk` were
 * added to the union and fell through to the fallback colour. They are listed
 * as `neutral` below because that is what the fallback gave them, not because
 * neutral was ever picked for them.
 */
const ACTION_BADGE_VARIANTS: Record<ModerationActionType, AdminBadgeVariant> = {
  ban: 'danger',
  unban: 'success',
  create_grant: 'success',
  create_point_grant: 'success',
  feature_puzzle: 'success',
  feature_memory_position: 'success',
  delete_post: 'caution',
  delete_position: 'caution',
  delete_challenge_result: 'caution',
  revoke_grant: 'caution',
  unfeature_puzzle: 'caution',
  unfeature_memory_position: 'caution',
  delete_game_comment: 'caution',
  delete_game: 'caution',
  reset_profile: 'caution',
  resolve_report: 'caution',
  dismiss_report: 'neutral',
  redact_report: 'caution',
  allow_flagged_content: 'success',
  grant_rank: 'neutral',
  delete_chunk: 'neutral',
  // A member article taken down by an admin. Editorial articles are never
  // moderated: they are ours, not a member's post.
  remove_article: 'caution',
  remove_chunk_edit_request: 'caution',
  remove_problem_revision: 'caution',
  remove_position_edit_request: 'caution',
};

/**
 * The badge colour for a stored `moderation_actions.action` value.
 *
 * Takes a string because the column is `varchar`: the table is append-only,
 * so a row can outlive the union member that wrote it. Such a value is drawn
 * `neutral`.
 */
export function actionBadgeVariant(action: string): AdminBadgeVariant {
  return Object.hasOwn(ACTION_BADGE_VARIANTS, action)
    ? ACTION_BADGE_VARIANTS[action as ModerationActionType]
    : 'neutral';
}
