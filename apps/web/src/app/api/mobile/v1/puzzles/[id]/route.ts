import { problemGet } from '@/lib/mobile-api/problem-routes';
import { getMobilePuzzle } from '@/lib/mobile-api/puzzles';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * One puzzle with its solution lines (the web's session page sends the same
 * lines to the browser): a featured one, or the caller's own. See {@link problemGet}.
 */
export const GET = problemGet('puzzles/[id]', getMobilePuzzle);

export const OPTIONS = mobilePreflight;
