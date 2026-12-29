import { problemEditRequestActionPost } from '@/lib/mobile-api/problem-routes';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

export const POST = problemEditRequestActionPost(
  'puzzles/[id]/edit-requests/[requestId]/[action]',
  'puzzle'
);

export const OPTIONS = mobilePreflight;
