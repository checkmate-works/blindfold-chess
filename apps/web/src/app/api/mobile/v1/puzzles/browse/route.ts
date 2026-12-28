import { browseProblemsGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/** A page of the puzzles members submitted: see {@link browseProblemsGet}. */
export const GET = browseProblemsGet('puzzles/browse', 'puzzle');

export const OPTIONS = mobilePreflight;
