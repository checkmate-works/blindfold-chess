import { problemHistoryGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = problemHistoryGet('puzzles/[id]/history', 'puzzle');

export const OPTIONS = mobilePreflight;
