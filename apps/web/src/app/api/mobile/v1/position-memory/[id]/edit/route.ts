import { problemEditGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * What the author's edit of their position-memory problem starts from
 * (`MobileProblemEditSource`), tag ids included, which is why it is not part
 * of the open `GET position-memory/[id]`. 404 `notFound` for any problem that
 * is not the caller's to edit: missing, deleted, someone else's or of the
 * other kind. 401 `unauthorized`, 403 `banned`; no rate limit.
 */
export const GET = problemEditGet('position-memory/[id]/edit', 'memory');

export const OPTIONS = mobilePreflight;
