import { problemLikeHandlers } from '@/lib/mobile-api/problem-like-route';
import { isMobilePuzzle } from '@/lib/mobile-api/puzzles';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/** A featured puzzle's like: see {@link problemLikeHandlers}. */
export const { GET, POST } = problemLikeHandlers('puzzles/[id]/like', isMobilePuzzle);

export const OPTIONS = mobilePreflight;
