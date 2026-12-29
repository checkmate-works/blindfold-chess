import { problemHistoryGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = problemHistoryGet('position-memory/[id]/history', 'memory');

export const OPTIONS = mobilePreflight;
