import { listLikedMobileChunks } from '@/lib/mobile-api/chunks';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/** One page of the chunks the member liked, the latest like first, among those the app shows them. (`MobileChunksPage`; `?page=`). */
export async function GET(request: Request) {
  return withMobileErrors('chunks/liked', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    const page = parsePageParam(new URL(request.url).searchParams.get('page'));
    return mobileJson(await listLikedMobileChunks(auth.user.id, page));
  });
}

export const OPTIONS = mobilePreflight;
