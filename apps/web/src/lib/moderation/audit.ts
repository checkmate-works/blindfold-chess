import type { moderationActions } from '@/lib/db';
import { moderationActions as moderationActionsTable } from '@/lib/db';
import type { DbTx } from '@/lib/db/types';

/**
 * Every operation an admin can perform that leaves an audit trail.
 *
 * A union, not a free string, so a typo produces a compile error instead of a
 * row that no dashboard filter will ever match — `moderation_actions` is
 * append-only, so a mistyped action is permanent. The DB column stays
 * `varchar` on purpose (see the table's TSDoc): adding a value here needs no
 * migration.
 */
export type ModerationActionType =
  | 'ban'
  | 'unban'
  | 'grant_rank'
  | 'delete_post'
  | 'delete_chunk'
  | 'delete_position'
  | 'feature_puzzle'
  | 'unfeature_puzzle'
  | 'feature_memory_position'
  | 'unfeature_memory_position'
  | 'create_grant'
  | 'revoke_grant'
  /**
   * An admin coin grant. Nothing writes this since the coin economy was
   * retired (2026-11); it stays in the union because the audit log still
   * holds the rows and has to label them.
   */
  | 'create_point_grant'
  /**
   * A challenge result removed from every ranking. The removed row survives
   * with `deleted_at` set, but the all-time best and the player's EXP total it
   * fed are rebuilt in the same transaction, so this row's metadata is the
   * only record of what they were at removal time. Always carries a reason.
   */
  | 'delete_challenge_result'
  /**
   * A shared-game comment removed by an admin (soft delete). Before this an
   * author could delete their own comment but nobody else could, so a
   * reported comment had no remedy. Always carries a reason.
   */
  | 'delete_game_comment'
  /**
   * A published game taken down by an admin (soft delete), as the "Remove
   * content" of a `game` report: what is reported is its title and
   * description, and taking the game down is the only way to remove them.
   * `metadata` holds the title, description and author as they were.
   * Always carries a reason.
   */
  | 'delete_game'
  /**
   * A profile's public fields (display name, bio, flair, external account
   * names, avatar) cleared by an admin. The username is left alone: it passed
   * the name filter at registration and is the URL and cache key, so a bad
   * name is dealt with by a ban instead. `metadata` holds the cleared values.
   */
  | 'reset_profile'
  /**
   * The open reports on one target closed as handled. Reports have their own
   * state table (`content_reports`); this row is the audit record of the
   * decision: `targetType` / `targetId` are the reported content, and
   * `metadata.reportIds` lists the reports it closed. Written alongside the
   * remedy (`delete_post`, `ban`, ...) when there was one, or alone when the
   * moderator closed the reports as already handled.
   */
  | 'resolve_report'
  /**
   * The open reports on one target closed with nothing wrong found. Same
   * shape as `resolve_report`. Counted in the reporter's history on the admin
   * screen, which is how a member filing false reports is noticed.
   */
  | 'dismiss_report'
  | 'redact_report'
  /**
   * Content the automated checks had flagged, allowed by an admin: its
   * verdict was rewritten from `flagged` to `passed`, a person's decision
   * outranking the classifier's. That rewrite erases the reasons it was
   * flagged for, so `metadata` (the kind, the reasons, the author and the
   * text or avatar URL) is what is left of the wrong verdict. The allowance
   * covers only that content: an edit is judged again. For an avatar or a
   * bio the target is the `user`. Always carries a reason.
   */
  | 'allow_flagged_content'
  /**
   * A member article taken down by an admin: its status set to `'removed'`,
   * the row kept. `metadata` holds the slug, the title and the author as they
   * were. Always carries a reason.
   */
  | 'remove_article'
  /**
   * A chunk edit request removed by an admin: its status set to `'removed'`,
   * the row kept. `metadata` holds the proposed title and description, the
   * comment, the proposer, the chunk and the status it had. Always carries a
   * reason.
   */
  | 'remove_chunk_edit_request'
  /**
   * One edit removed from a problem's edit history by an admin. The row is
   * deleted, unlike the soft deletes above, so `metadata` holds the only copy
   * of it: the changes (the words before and after), the problem, the editor
   * and when the edit was made. The problem itself is unchanged. Always
   * carries a reason.
   */
  | 'remove_problem_revision'
  /**
   * An edit request for a problem removed by an admin: its status set to
   * `'removed'`, the row kept. `metadata` holds the comment, the proposed
   * tag ids, the proposer, the problem and the status it had. Always carries
   * a reason.
   */
  | 'remove_position_edit_request';

/** What the action was performed on. Pairs with `targetId`. */
export type ModerationTargetType =
  | 'user'
  | 'topic_post'
  | 'chunk'
  | 'position'
  /** A `challenge_results` row; `targetId` is the result id, not the player's. */
  | 'challenge_result'
  /** A `game_comments` row. */
  | 'game_comment'
  /** A `games` row: a published game. */
  | 'game'
  /** An `articles` row: a member article (`origin = 'member'`). */
  | 'article'
  /**
   * A `chunk_edit_requests` row: a suggested title or description for a
   * draft chunk.
   */
  | 'chunk_edit_request'
  /**
   * A `position_content_revisions` row: one edit in a problem's history. The
   * row is gone once it is removed; `metadata.positionId` names the problem.
   */
  | 'problem_revision'
  /**
   * A `position_edit_requests` row: tags suggested for a puzzle or a
   * position-memory problem, with the proposer's comment.
   */
  | 'position_edit_request';

type LogInput = {
  /** The admin performing the action (`requireAdmin()`'s `userId`). */
  actorId: string;
  action: ModerationActionType;
  targetType: ModerationTargetType;
  targetId: string;
  /** Human-readable justification, where the surface collects one. */
  reason?: string | null;
  /** Action-specific context — the deleted content, the grant's terms. */
  metadata?: Record<string, unknown>;
  /**
   * Caller's IP, for forensic analysis of admin actions.
   *
   * Resolve it with `getClientIp()` BEFORE opening the transaction: it reads
   * request headers, and every existing caller does so, keeping the
   * transaction to database work.
   */
  ipAddress: string | null;
};

/**
 * Append one row to the moderation audit trail, inside the caller's
 * transaction so the record and the change it describes commit together.
 *
 * Ten admin actions wrote this insert out themselves. The field set is not
 * the interesting part — the constraints are: the action and target vocabularies
 * are closed (see {@link ModerationActionType}), the row is immutable once
 * written, and the IP has to be resolved outside the transaction. None of that
 * is visible at a bare `tx.insert(...)` call, which is how `reason: null` came
 * to be spelled explicitly at some sites and omitted at others.
 */
export async function logModerationAction(tx: DbTx, input: LogInput): Promise<void> {
  await tx.insert(moderationActionsTable).values({
    actorId: input.actorId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    // Normalized rather than passed through: the column is nullable with no
    // default, and callers were split between spelling this null and omitting
    // it for the same meaning.
    reason: input.reason ?? null,
    // Omitted when absent so the column's `{}` default applies, which is what
    // the callers that never set it were relying on.
    ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    ipAddress: input.ipAddress,
  } satisfies typeof moderationActions.$inferInsert);
}
