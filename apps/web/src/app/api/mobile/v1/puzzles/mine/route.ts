import { ownProblemsGet } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = ownProblemsGet('puzzles/mine', 'puzzle');

export const OPTIONS = mobilePreflight;
