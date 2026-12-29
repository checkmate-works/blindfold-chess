import { problemEditRequestsGet, problemEditRequestsPost } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const GET = problemEditRequestsGet('position-memory/[id]/edit-requests', 'memory');

export const POST = problemEditRequestsPost('position-memory/[id]/edit-requests', 'memory');

export const OPTIONS = mobilePreflight;
