import { browseProblemsGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/** A page of the position-memory problems members submitted: see {@link browseProblemsGet}. */
export const GET = browseProblemsGet('position-memory/browse', 'memory');

export const OPTIONS = mobilePreflight;
