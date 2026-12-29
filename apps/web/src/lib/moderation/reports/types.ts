/**
 * Vocabulary of content reports (通報): what can be reported, why, and the
 * states a report moves through.
 *
 * Plain values and types only — no `server-only`, no database import — so
 * the report page's Client Components, the mobile API route and the admin
 * queue all name the same strings. The database columns are `varchar`, so
 * adding a value here needs no migration; the lists are closed here so that a
 * typo is a compile error rather than a row no queue filter matches.
 */
import { REPORT_REASONS } from '@blindfold-chess/features/mobile-api';
import type { MobileReportRequest, ReportReason } from '@blindfold-chess/features/mobile-api';

export {
  REPORT_DETAILS_MAX_LENGTH,
  REPORT_REASONS,
  reportDetailsProblem,
} from '@blindfold-chess/features/mobile-api';
export type { ReportReason } from '@blindfold-chess/features/mobile-api';

/**
 * What a member can report.
 *
 * The set is deliberately limited to what the moderators can act on: each
 * type can be removed by an admin (soft delete) or, for a profile, reset or
 * banned. A report on something nobody can remove would be a promise the
 * service cannot keep, so repertoires are not reportable yet: a profile
 * report or the contact form covers them.
 *
 * `game` is a published game, and what is reported is its title and
 * description — the only text in it its author wrote (the moves are what was
 * played). Its "Remove content" takes the game down (soft delete), which
 * removes the text with it. Reporting the author (`user`) instead was not
 * enough: the remedies for a profile are resetting it or banning its member,
 * and neither takes the offending title down. The app reports a game from
 * the published games it shows; the web's report page accepts the type but
 * no web screen links to it yet.
 *
 * `article` is a member's article (会員記事, `articles.origin = 'member'`)
 * while its public page serves it. Editorial articles share the table but are
 * not reportable: they are written by the service, not posted by a member,
 * so there is no member to report and no moderation remedy that fits; the
 * reader treats their ids as missing. "Remove content" sets the article's
 * status to `removed` (audit action `remove_article`, target type
 * `article`), which hides it from every public read while keeping the row as
 * the evidence the report was resolved against. The entry link sits on the
 * article's public page.
 *
 * `chunk_edit_request` is a suggestion for a draft chunk: its proposed title
 * and description and the proposer's reason. Reporting the proposer (`user`)
 * instead gave the moderators no text to judge and no remedy but a ban, and
 * hid every request of that member from the reporter. "Remove content" sets
 * the request's status to `removed` (audit action
 * `remove_chunk_edit_request`), which takes it out of every list while
 * keeping the row. The entries are the "⋯" on a request in the chunk's list,
 * on the web and in the app.
 *
 * `position_edit_request` is a suggestion of tags for a puzzle or a
 * position-memory problem, reported for its comment: the one text in it the
 * proposer wrote (the tags are ids of glossary themes and of chunks, which
 * are reported as chunks). "Remove content" sets the request's status to
 * `removed` (audit action `remove_position_edit_request`), which takes it
 * out of every list while keeping the row. The entries are the "⋯" on a
 * request in the problem's list of suggestions, on the web and in the app.
 *
 * Adding a target needs all of the following, in this order:
 *  1. A way for an admin to remove or neutralise it, logged to the moderation
 *     audit trail (`ModerationActionType`).
 *  2. A branch in `loadReportTarget` / `loadReportTargetForAdmin`
 *     (`./targets.ts`) that reads the row, builds the snapshot and decides
 *     whether the viewer can currently see it.
 *  3. A label for the report page (`report.targetLabel.<type>` in every
 *     locale's messages).
 *  4. The entry link (report href) on the surface that shows the content.
 *  5. The same member in `MobileReportRequest['targetType']`
 *     (`@blindfold-chess/features/mobile-api`); the type check at the bottom
 *     of this file fails until both lists agree.
 *
 * The target is polymorphic (`target_type` + `target_id`), the same shape as
 * `moderation_actions` and `likes`, so none of this needs a schema change.
 */
export const REPORT_TARGET_TYPES = [
  'topic_post',
  'game_comment',
  'user',
  'chunk',
  'position',
  'game',
  'article',
  'chunk_edit_request',
  'position_edit_request',
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

/**
 * A report is `open` until a moderator resolves its target: `actioned` when
 * something was done (removed, reset, banned, or closed as handled),
 * `dismissed` when nothing was wrong. The database enforces that
 * `resolved_at` is set exactly when the status is not `open`.
 */
export const REPORT_STATUSES = ['open', 'actioned', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/**
 * New reports one member may file in a trailing 24 hours. This is the
 * promise on the moderators' workload, so it is counted under a per-reporter
 * lock together with the insert, not by the generic rate limiter.
 */
export const REPORTS_PER_DAY = 20;

/**
 * One attachment of a reported post, as it was when reported.
 *
 * Text-representable attachments carry their content (PGN text, FEN, the
 * embedded game's URL or id, the video URL). An image carries only its
 * storage path: the image itself is not copied, because keeping a possibly
 * illegal image would mean owning where it is stored, for how long and how it
 * is erased. While a report is open the admin screen shows the current image,
 * so a moderator can look before deleting; if the author deletes the image
 * first, it can no longer be checked.
 */
export type ReportSnapshotAttachment = {
  kind: 'image' | 'pgn' | 'game_embed' | 'fen' | 'video';
  value: string | null;
};

/**
 * A copy of the reported content taken at report time, stored in
 * `content_reports.content_snapshot`.
 *
 * It lets a moderator see what was reported even after the author edits or
 * deletes it. Profile snapshots include the username and public profile fields;
 * arbitrary text may also identify people. Clearing account FKs does not
 * anonymize evidence. Admin evidence erasure clears snapshots and reporter
 * details without changing hashes, report outcomes or existing audit records.
 * See docs/moderation-runbook.md for retention review and erasure.
 */
export type ReportSnapshot = {
  title: string | null;
  body: string | null;
  context: Record<string, string | number | null>;
  attachments: ReportSnapshotAttachment[];
};

export function isReportTargetType(value: unknown): value is ReportTargetType {
  return typeof value === 'string' && (REPORT_TARGET_TYPES as readonly string[]).includes(value);
}

export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && (REPORT_REASONS as readonly string[]).includes(value);
}

/**
 * The key a target is known by on the client: in `SessionUser.openReportKeys`
 * and `useAuth().reportedTargetKeys`.
 */
export function reportTargetKey(targetType: string, targetId: string): string {
  return `${targetType}:${targetId}`;
}

// The mobile API package cannot import this module, so it spells the target
// types out again. This alias fails to compile when one side gains or loses a
// member without the other.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
type _TargetTypesMatchMobileApi = Assert<Same<ReportTargetType, MobileReportRequest['targetType']>>;

/**
 * How long the terms give us to review a report, in hours. The Sentry warning
 * for overdue reports and the admin queue's "danger" age both count from this,
 * so the queue turns red at the moment the warning would fire.
 */
export const REPORT_REVIEW_DEADLINE_HOURS = 24;
