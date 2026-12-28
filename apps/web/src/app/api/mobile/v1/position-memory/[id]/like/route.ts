import { isMobileMemoryPosition } from '@/lib/mobile-api/memory-positions';
import { problemLikeHandlers } from '@/lib/mobile-api/problem-like-route';
import { mobilePreflight } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/** A position-memory problem's like: see {@link problemLikeHandlers}. */
export const { GET, POST, PUT, DELETE } = problemLikeHandlers(
  'position-memory/[id]/like',
  isMobileMemoryPosition
);

export const OPTIONS = mobilePreflight;
