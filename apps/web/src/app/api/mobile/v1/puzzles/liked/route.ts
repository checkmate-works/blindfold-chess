import { likedProblemsGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = likedProblemsGet('puzzles/liked', 'puzzle');

export const OPTIONS = mobilePreflight;
