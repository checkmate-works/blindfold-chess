import { problemAuthorGet } from '@/lib/mobile-api/problem-author-route';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = problemAuthorGet('puzzles/[id]/author', 'puzzle');

export const OPTIONS = mobilePreflight;
