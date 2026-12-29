import { problemEditRequestsGet, problemEditRequestsPost } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = problemEditRequestsGet('puzzles/[id]/edit-requests', 'puzzle');

export const POST = problemEditRequestsPost('puzzles/[id]/edit-requests', 'puzzle');

export const OPTIONS = mobilePreflight;
