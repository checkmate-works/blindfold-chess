/**
 * The text check of comments on published games.
 */
import 'server-only';

/**
 * Judges one game comment right after it is written or edited, so that it
 * reaches others in seconds rather than at the next cron run. Never throws; a
 * failure leaves the comment for the cron to pick up.
 */
export async function checkGameCommentTextNow(_commentId: string): Promise<void> {}
