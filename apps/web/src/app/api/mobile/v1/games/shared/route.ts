import { after } from 'next/server';

import type {
  MobilePublishGameRequest,
  MobilePublishGameResponse,
} from '@blindfold-chess/features/mobile-api';

import { userHasProfile } from '@/lib/auth';
import { checkGameTextNow } from '@/lib/content/check-unchecked-game-texts';
import { type PublishGameInput, publishGameForAuthor } from '@/lib/games/publish-game-for-author';
import { parseSharedGamesSort } from '@/lib/games/shared-sort';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { listMobileSharedGames, mobileSharedGamesLocale } from '@/lib/mobile-api/shared-games';
import { parsePageParam } from '@/lib/pagination';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * One page of the published games for the signed-in member
 * (`MobileSharedGamesPage`): `?sort=` one of the web gallery's
 * orders (`new` when missing or unknown), `?page=` 1-based, `?locale=` the
 * language the opening names are sent in.
 *
 * Only a registered member who is not suspended may read it; signed out is
 * 401, suspended 403 `banned`, unregistered 403 `profileRequired`, as on the
 * leaderboard: the list names other members, and only a registered member
 * can report or block one. 503 when the viewer's blocks cannot be read.
 */
export async function GET(request: Request) {
  return withMobileErrors('games/shared', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listMobileSharedGames(auth.user.id, {
        sort: parseSharedGamesSort(query.get('sort') ?? undefined),
        page: parsePageParam(query.get('page')),
        locale: mobileSharedGamesLocale(query.get('locale')),
      })
    );
  });
}

/**
 * Publishes a game played in the app as a shared game, from a
 * `MobilePublishGameRequest`, and answers 201 `{ id, grantedRanks }` (rank
 * slugs, lowest first; empty when none), as the web's publish does.
 *
 * Registered members only. The web also lets a player with no account
 * publish and hands them a manage token instead of an author; the app does
 * not, and signed out its publish button leads to registration. A game
 * published without an account is never shown in the app (the app lists only
 * games by members it can name, whose text has been checked), so the player
 * could not even see their own game there, and the token would need storage
 * and a claim flow of its own in the app. So: no token is 401 `unauthorized`,
 * and a signed-in user who has not picked a username yet is 403
 * `profileRequired`.
 *
 * The rest is `publishGameForAuthor`, shared with the web so the two cannot
 * disagree on what may be published; its refusals are answered with
 * {@link publishRefusalStatus}. A body that is not a JSON object is 400
 * `invalid_input`.
 *
 * The app plays Stockfish only, so an `engine` of any other kind is 422
 * `invalid_engine`.
 *
 * `setupPlies` is passed on, as the web's publish does: a game the app
 * started from an opening or a pasted PGN begins with moves the player did
 * not play, and the published game must keep saying how many, or its review
 * would count them as the player's. The route does not check the value
 * itself: the shared core keeps only an integer from 1 to `moves.length` and
 * reads anything else as no setup prefix, without an error, so the web and
 * the app cannot disagree on it. A value that is not a number is passed as
 * null (no prefix). The app keeps no archive of undone moves, so `undoneLogs`
 * is never passed on, whatever the body holds.
 *
 * Rate limited per member with the web's per-IP publish budget. Once the
 * response is out, the new game's title and description are sent to the
 * text check.
 */
export async function POST(request: Request) {
  return withMobileErrors('games/shared', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.publishGame });
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;
    if (!(await userHasProfile(userId))) return mobileError('profileRequired', 403);

    const body = await readJsonBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return mobileError('invalid_input', 400);
    }
    const input = toPublishGameInput(
      body as Partial<Record<keyof MobilePublishGameRequest, unknown>>
    );
    if (!input) return mobileError('invalid_engine', 422);

    const result = await publishGameForAuthor({ authorId: userId, input });
    if (!result.ok) return mobileError(result.error, publishRefusalStatus(result.error));
    after(() => checkGameTextNow(result.id));
    return mobileJson(
      {
        id: result.id,
        grantedRanks: result.grantedRanks.map((rank) => rank.slug),
      } satisfies MobilePublishGameResponse,
      { status: 201 }
    );
  });
}

/**
 * 403 for a refusal of the member (a ban, the terms); 422 with the error as
 * is for the request's own errors (the snapshot's fields, illegal moves, a
 * blocked word), which the app shows rather than retries.
 */
function publishRefusalStatus(error: string): 403 | 422 {
  return error === TERMS_ACCEPTANCE_REQUIRED_ERROR || error === 'forbidden' ? 403 : 422;
}

/**
 * The request as the shared publish core reads it, or null for an engine
 * that is not Stockfish. The remaining fields go through unchecked: the core
 * validates every one of them (`setupPlies` only has a non-number turned into
 * null, so that the input never carries a value of the wrong type).
 */
function toPublishGameInput(
  body: Partial<Record<keyof MobilePublishGameRequest, unknown>>
): PublishGameInput | null {
  const engine = body.engine as Partial<MobilePublishGameRequest['engine']> | null | undefined;
  if (!engine || typeof engine !== 'object' || engine.kind !== 'stockfish') return null;
  return {
    title: body.title,
    description: body.description,
    moves: body.moves,
    startingFen: body.startingFen,
    setupPlies: typeof body.setupPlies === 'number' ? body.setupPlies : null,
    playerColor: body.playerColor,
    engineConfig: { kind: 'stockfish', skillLevel: engine.skillLevel },
    result: body.result,
    operationLogs: body.operationLogs,
    operationTotals: body.operationTotals,
    playSettings: body.playSettings,
    playSettingsLog: body.playSettingsLog,
  } as PublishGameInput;
}

export const OPTIONS = mobilePreflight;
