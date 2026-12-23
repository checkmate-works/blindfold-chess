import { getMobileMemoryPosition } from '@/lib/mobile-api/memory-positions';
import { problemGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * One position-memory problem (title, FEN and the author's description): a
 * featured one, or the caller's own. See {@link problemGet}.
 */
export const GET = problemGet('position-memory/[id]', getMobileMemoryPosition);

export const OPTIONS = mobilePreflight;
