import { getMobileMemoryPosition } from '@/lib/mobile-api/memory-positions';
import { problemDelete, problemGet, problemPatch } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * One position-memory problem (title, FEN and the author's description): a
 * featured one, or the caller's own. See {@link problemGet}.
 */
export const GET = problemGet('position-memory/[id]', getMobileMemoryPosition);

/**
 * The author's edit of their position-memory problem
 * (`MobileProblemUpdateRequest`): 200 `MobileProblemUpdated`. `solution` is
 * not read. A tag list left out is left as it is. 400 `invalidInput` for a
 * body of the wrong shape; 422 `titleRequired`, `titleTooLong`,
 * `descriptionTooLong`, `positionInvalid` or `invalidInput` for its content;
 * 403 `moderation.termsAcceptanceRequired` until the current terms are
 * accepted; 404 `notFound` for any problem that is not the caller's to edit.
 * 401 `unauthorized`, 403 `banned` and 429 `rateLimited` as everywhere.
 */
export const PATCH = problemPatch('position-memory/[id]', 'memory');

/**
 * The author's deletion of their position-memory problem: 200 `{ success: true
 * }`, and 404 `notFound` for any problem that is not the caller's, one already
 * deleted included. 401 `unauthorized`, 403 `banned`, 429 `rateLimited`.
 */
export const DELETE = problemDelete('position-memory/[id]', 'memory');

export const OPTIONS = mobilePreflight;
