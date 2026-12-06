/**
 * The terms of service version, and the error codes of the consent flow.
 *
 * Plain values — no `server-only` — so the terms page, the consent prompt
 * and the mobile API all read the same constant.
 */

/**
 * The version of the terms of service in force: the date of its last
 * meaningful revision, `YYYY-MM-DD`.
 *
 * @design One value is both the version and the "last updated" date
 * The terms page shows this as its last-updated date. Keeping a version and a
 * date separately invites updating one and forgetting the other.
 *
 * @design Raise it only when the meaning of the terms changes
 * Every member's recorded acceptance is per version, so raising this asks
 * every member to accept again (the consent prompt reappears, and the write
 * paths that publish content refuse until they do). Do that when a clause's
 * meaning changes — a new obligation, a new prohibition, a changed remedy —
 * and not for typo fixes, rewording that keeps the meaning, or translation
 * touch-ups.
 */
export const CURRENT_TERMS_VERSION = '2026-12-06';

/**
 * Returned by a write path when the member has not accepted the current
 * terms. A message key (`moderation.termsAcceptanceRequired`), so the form
 * that called the action can show it as is.
 */
export const TERMS_ACCEPTANCE_REQUIRED_ERROR = 'moderation.termsAcceptanceRequired';

/**
 * Returned when a member accepts a version other than the current one —
 * typically a page or app screen loaded before a new version was deployed.
 * Nothing is recorded; the client reloads the terms and asks again.
 */
export const TERMS_VERSION_MISMATCH_ERROR = 'termsVersionMismatch';
