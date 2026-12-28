import { problemDelete, problemGet, problemPatch } from '@/lib/mobile-api/problem-routes';
import { getMobilePuzzle } from '@/lib/mobile-api/puzzles';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * One puzzle with its solution lines (the web's session page sends the same
 * lines to the browser): a featured one, or one the app offers the caller. See {@link problemGet}.
 */
export const GET = problemGet('puzzles/[id]', getMobilePuzzle);

/**
 * The author's edit of their puzzle (`MobileProblemUpdateRequest`): 200
 * `MobileProblemUpdated`. `solution` is required. A tag list left out is left
 * as it is. 400 `invalidInput` for a body of the wrong shape; 422
 * `titleRequired`, `titleTooLong`, `descriptionTooLong`, `positionInvalid`,
 * `solutionRequired`, `solutionInvalid` or `invalidInput` for its content; 403
 * `moderation.termsAcceptanceRequired` until the current terms are accepted;
 * 404 `notFound` for any problem that is not the caller's to edit. 401
 * `unauthorized`, 403 `banned` and 429 `rateLimited` as everywhere.
 */
export const PATCH = problemPatch('puzzles/[id]', 'puzzle');

/**
 * The author's deletion of their puzzle: 200 `{ success: true }`, and 404
 * `notFound` for any problem that is not the caller's, one already deleted
 * included. 401 `unauthorized`, 403 `banned`, 429 `rateLimited`.
 */
export const DELETE = problemDelete('puzzles/[id]', 'puzzle');

export const OPTIONS = mobilePreflight;
