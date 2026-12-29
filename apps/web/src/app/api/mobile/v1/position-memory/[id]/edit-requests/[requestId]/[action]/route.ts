import { problemEditRequestActionPost } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const POST = problemEditRequestActionPost(
  'position-memory/[id]/edit-requests/[requestId]/[action]',
  'memory'
);

export const OPTIONS = mobilePreflight;
