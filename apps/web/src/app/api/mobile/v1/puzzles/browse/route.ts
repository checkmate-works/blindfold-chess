import { MOBILE_PUZZLE_SORTS, type MobilePuzzleSort } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { listMobilePuzzleCatalog } from '@/lib/mobile-api/puzzle-catalog';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/** The `?sort=` the app sent, or `new` for a missing or unknown one. */
function parseSort(value: string | null): MobilePuzzleSort {
  return MOBILE_PUZZLE_SORTS.find((sort) => sort === value) ?? 'new';
}

/**
 * One page of the puzzles members submitted (`MobilePuzzleCatalogPage`;
 * `?sort=new|popular|active`, `?page=`), newest first by default.
 *
 * Signed out is 401, suspended 403 `banned`, without a username 403
 * `profileRequired`: a puzzle is text a member wrote, and only a registered
 * member can report it or block its author. Which puzzles are sent is
 * `@/lib/mobile-api/puzzle-catalog`.
 */
export async function GET(request: Request) {
  return withMobileErrors('puzzles/browse', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listMobilePuzzleCatalog(auth.user.id, {
        sort: parseSort(query.get('sort')),
        page: parsePageParam(query.get('page')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
