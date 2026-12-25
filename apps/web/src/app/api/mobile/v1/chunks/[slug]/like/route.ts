import { setMobileChunkLike } from '@/lib/mobile-api/chunks';
import { authorizeLiker, likeToggleResponse } from '@/lib/mobile-api/likes';
import { mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string }> };

/**
 * Sets (`POST`) and clears (`DELETE`) the member's like on the chunk: 200
 * `{ liked, likeCount }`, 404 `notFound` for a chunk the app does not show
 * them. Each names the state it wants, so a retried request cannot undo
 * itself.
 */
async function setLike(request: Request, { params }: Params, liked: boolean) {
  return withMobileErrors('chunks/[slug]/like', async () => {
    const liker = await authorizeLiker(request);
    if (!liker.ok) return liker.response;
    const { slug } = await params;
    return likeToggleResponse(await setMobileChunkLike(liker.userId, slug, liked));
  });
}

export function POST(request: Request, context: Params) {
  return setLike(request, context, true);
}

export function DELETE(request: Request, context: Params) {
  return setLike(request, context, false);
}

export const OPTIONS = mobilePreflight;
