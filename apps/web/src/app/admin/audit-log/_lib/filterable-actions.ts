import type { ModerationActionType } from '@/lib/moderation/audit';

/**
 * Every moderation action, in the order the filter lists them.
 *
 * A `Record` keyed by the action union, not an array, so adding an action to
 * {@link ModerationActionType} is a compile error here until it is listed. As
 * an array it fell behind unnoticed: game removals, profile resets and report
 * decisions were in the log with no way to filter for them.
 */
const ACTIONS_IN_ORDER: Record<ModerationActionType, true> = {
  ban: true,
  unban: true,
  reset_profile: true,
  resolve_report: true,
  dismiss_report: true,
  redact_report: true,
  allow_flagged_content: true,
  delete_post: true,
  delete_game: true,
  delete_game_comment: true,
  remove_article: true,
  remove_chunk_edit_request: true,
  delete_position: true,
  remove_problem_revision: true,
  remove_position_edit_request: true,
  delete_chunk: true,
  delete_challenge_result: true,
  feature_puzzle: true,
  unfeature_puzzle: true,
  feature_memory_position: true,
  unfeature_memory_position: true,
  grant_rank: true,
  create_grant: true,
  revoke_grant: true,
  create_point_grant: true,
};

/** The action values the audit log's filter offers. */
export const FILTERABLE_ACTIONS: readonly string[] = Object.keys(ACTIONS_IN_ORDER);
