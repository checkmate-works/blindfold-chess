import type { ActionResult } from '@/lib/action-types';
import { ADMIN_IMAGE_MAX_FILE_SIZE } from '@/lib/images/policy';
import { MODERATION_REASON_MAX_LENGTH } from '@/lib/moderation/validate-reason';

/**
 * English text for every error code an admin Server Action can return, and for
 * those the article image route answers.
 *
 * Admin actions answer with a code, never a sentence: several of them share a
 * failure (`unauthorized`, `reasonRequired`, `reasonTooLong` come from helpers
 * used by half the surface), and a code is the only way for those to stay one
 * fact instead of drifting into three near-identical strings. The sentence the
 * operator reads is chosen here, at the UI boundary, by `adminErrorMessage`.
 *
 * These are not in the i18n message files because the admin surface is
 * English-only by construction — every admin page pins
 * `getTranslations({ locale: 'en' })` — so a namespace entry would add a lookup
 * that can only ever resolve one way.
 */
const ADMIN_ERROR_MESSAGES = {
  unauthorized: 'You are not authorized to do this.',

  // Reason validation, shared by every admin write that records an audit
  // reason — see `validateModerationReason`.
  reasonRequired: 'Reason is required.',
  reasonTooLong: `Reason must be ${MODERATION_REASON_MAX_LENGTH} characters or fewer.`,

  // Users and moderation (/admin/users).
  cannotBanSelf: 'You cannot ban yourself.',
  failedToBan: 'Failed to ban user.',
  bannedButSubscriptionNotCanceled:
    'User was banned, but their Stripe subscription could not be canceled. Cancel it in the Stripe dashboard.',
  failedToUnban: 'Failed to unban user.',
  invalidRank: 'Unknown rank.',
  rankNotFound: 'That rank has no matching database row yet.',
  alreadyGranted: 'This user already holds that rank.',
  failedToGrantRank: 'Failed to grant rank.',
  postNotFound: 'That post no longer exists.',
  commentNotFound: 'That comment no longer exists or has already been removed.',
  profileNotFound: 'That profile no longer exists. The account may have been deleted.',
  avatarNotCleared:
    'The profile fields were reset, but the avatar could not be removed. Run the reset again to retry.',

  // Content reports (/admin/reports).
  invalidReportTarget: 'That report target is not valid. Open it again from the report queue.',
  invalidResolution:
    'That action does not apply to this target. Remove content, reset a profile, or ban an author that still exists.',
  failedToRedactEvidence: 'Could not erase the saved evidence. Please retry.',
  reportResolutionBusy: 'Another moderator is processing this target. Try again after they finish.',
  reportReviewChanged: 'The reports or content changed. Review the refreshed page before deciding.',
  noOpenReports:
    'There are no open reports on this target. Someone may have resolved them already; reload the page.',
  removalFailed:
    'The content could not be removed, so the reports were left open. Reload the page and try again, or use "Mark handled" if it is already gone.',
  removedButReportsNotClosed:
    'The action was applied, but the reports could not be closed. Use "Mark handled" to close them.',
  failedToCloseReports: 'The reports could not be closed. Reload the page and try again.',
  resolvedButBanFailed:
    'The reports were closed, but the author could not be banned. Ban them from their user page.',

  // Flagged content (/admin/flagged-content).
  flaggedContentChanged: 'The content changed or was already handled. Reload the page.',

  // Member articles (/admin/member-articles).
  articleNotFound: 'That article does not exist or has already been removed.',

  // Images in an article's body (POST /api/admin/articles/[id]/images). The
  // codes are the route's, which spells them as every API route here does.
  forbidden: 'The request was refused. Reload the page and try again.',
  rateLimited: 'Too many requests. Wait a little and try again.',
  article_not_found: 'That article does not exist or has already been removed.',
  invalid_form_data: 'The image could not be read. Please try again.',
  file_required: 'The image could not be read. Please try again.',
  invalid_file_type: 'That file is not an image this editor accepts, or it is damaged.',
  file_too_large: `The image is too large. The maximum size is ${ADMIN_IMAGE_MAX_FILE_SIZE / 1024 / 1024} MB.`,
  upload_failed: 'The image could not be uploaded. Please try again.',
  insert_failed: 'The image could not be uploaded. Please try again.',

  // Notifications (/admin/notifications).
  invalidNotification: 'That notification is not valid. Reload the page and try again.',
  failedToMarkNotificationRead: 'Could not mark the notification read. Please retry.',

  // Challenge results (/admin/challenge-results).
  invalidChallengeResultId: 'Result ID must be a UUID.',
  challengeResultNotFound: 'That result does not exist or has already been removed.',
} as const satisfies Record<string, string>;

/** Every failure an admin action is allowed to report. */
export type AdminErrorCode = keyof typeof ADMIN_ERROR_MESSAGES;

/**
 * Outcome of an admin Server Action, with the failures it can report named in
 * the type.
 *
 * Constraining `E` to {@link AdminErrorCode} is what keeps the convention
 * enforceable rather than aspirational: an action that returns a sentence, or
 * a code nobody wrote a message for, fails to compile instead of shipping a
 * bare slug into the confirmation modal.
 *
 * @template E The error codes this action can return
 * @template T Additional fields to include on success (e.g., `{ id: string }`)
 */
export type AdminActionResult<
  E extends AdminErrorCode,
  T extends Record<string, unknown> = Record<never, never>,
> = ActionResult<T, E>;

const MESSAGES_BY_CODE: Record<string, string | undefined> = ADMIN_ERROR_MESSAGES;

/**
 * The sentence to show an admin for an error an action returned.
 *
 * Unknown input is handed back unchanged, which is what lets the admin hooks
 * apply this unconditionally: the actions still returning prose (articles,
 * announcements) pass through untouched, and converting one
 * of them is a matter of adding its codes above with no change at the call
 * site. Applying it in the hooks rather than per button is deliberate — the
 * per-component mapping it replaces was missing from three of the five
 * confirmation dialogs, and a missing mapping shows the operator the raw
 * token with nothing failing anywhere.
 */
export function adminErrorMessage(code: string): string {
  return MESSAGES_BY_CODE[code] ?? code;
}

/** The message for a code known at author time, e.g. for a client-side check. */
export function adminErrorMessageFor(code: AdminErrorCode): string {
  return ADMIN_ERROR_MESSAGES[code];
}
