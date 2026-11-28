import { getMobileMemoryPosition } from '@/lib/mobile-api/memory-positions';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * One featured position-memory problem: title, FEN and the author's
 * description. 404 for any position that is not featured.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withMobileErrors('position-memory/[id]', async () => {
    const { id } = await params;
    const position = await getMobileMemoryPosition(id);
    return position ? mobileJson(position) : mobileError('notFound', 404);
  });
}

export const OPTIONS = mobilePreflight;
