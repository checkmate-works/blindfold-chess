import { problemAuthorGet } from '@/lib/mobile-api/problem-author-route';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = problemAuthorGet('position-memory/[id]/author', 'memory');

export const OPTIONS = mobilePreflight;
