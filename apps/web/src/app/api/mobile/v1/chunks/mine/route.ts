import { listOwnMobileChunks } from '@/lib/mobile-api/chunks';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/** One page of the member's own chunks, of either status, newest first, checked or not. (`MobileChunksPage`; `?page=`). */
export async function GET(request: Request) {
  return withMobileErrors('chunks/mine', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    const page = parsePageParam(new URL(request.url).searchParams.get('page'));
    return mobileJson(await listOwnMobileChunks(auth.user.id, page));
  });
}

export const OPTIONS = mobilePreflight;
