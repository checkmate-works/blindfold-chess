import { after } from 'next/server';

import type { MobileUpdateSharedGameRequest } from '@blindfold-chess/features/mobile-api';

import { userHasProfile } from '@/lib/auth';
import { checkGameTextNow } from '@/lib/content/check-unchecked-game-texts';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import {
  deleteSharedGameForOwner,
  sharedGameWriteResponse,
  updateSharedGameForOwner,
} from '@/lib/mobile-api/shared-game-writes';
import { getMobileSharedGame, mobileSharedGamesLocale } from '@/lib/mobile-api/shared-games';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/**
 * One published game's page for the signed-in member
 * (`MobileSharedGameDetail`; `?locale=` the language of the opening name).
 *
 * The same guard as the shared list: signed out is 401, suspended 403
 * `banned`, unregistered 403 `profileRequired`. 404 `notFound` for every game
 * the viewer may not be shown, whatever the reason, so the answer cannot
 * tell them that its author blocked them (`getMobileSharedGame`). The
 * viewer's own game is shown before the text check passes it.
 */
export async function GET(request: Request, { params }: Params) {
  return withMobileErrors('games/shared/[id]', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const { id } = await params;
    const locale = mobileSharedGamesLocale(new URL(request.url).searchParams.get('locale'));
    const game = await getMobileSharedGame(auth.user.id, id, locale);
    return game ? mobileJson(game) : mobileError('notFound', 404);
  });
}

/**
 * The owner's edit of the title and description
 * (`MobileUpdateSharedGameRequest`): 200 `{ success: true }`, 404 `notFound`
 * for a game the member does not own, 403 for the terms, 422 for the field
 * and block-list errors (`updateSharedGameForOwner`). A body that is not a
 * JSON object is 400 `invalid_input`. The edited text is sent to the text
 * check again once the response is out.
 */
export async function PATCH(request: Request, { params }: Params) {
  return withMobileErrors('games/shared/[id]', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;

    const body = await readJsonBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return mobileError('invalid_input', 400);
    }
    const { title, description } = body as Partial<
      Record<keyof MobileUpdateSharedGameRequest, unknown>
    >;
    const { id } = await params;
    const result = await updateSharedGameForOwner(auth.user.id, id, { title, description });
    if ('success' in result) after(() => checkGameTextNow(id));
    return sharedGameWriteResponse(result);
  });
}

/**
 * The owner's withdrawal of the game (a soft delete): 200 `{ success: true }`,
 * 404 `notFound` for a game the member does not own (`deleteSharedGameForOwner`).
 */
export async function DELETE(request: Request, { params }: Params) {
  return withMobileErrors('games/shared/[id]', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;

    const { id } = await params;
    return sharedGameWriteResponse(await deleteSharedGameForOwner(auth.user.id, id));
  });
}

export const OPTIONS = mobilePreflight;
