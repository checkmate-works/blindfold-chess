import { listMobileMemoryPositions } from '@/lib/mobile-api/memory-positions';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/** The featured position-memory problems. Public: no sign-in needed. */
export async function GET() {
  return withMobileErrors('position-memory', async () =>
    mobileJson(await listMobileMemoryPositions())
  );
}

export const OPTIONS = mobilePreflight;
