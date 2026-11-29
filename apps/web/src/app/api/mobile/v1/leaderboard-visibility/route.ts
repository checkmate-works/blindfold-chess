import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { writeLeaderboardHidden } from '@/lib/users/leaderboard-visibility';

export const dynamic = 'force-dynamic';

/**
 * Sets the signed-in user's leaderboard opt-out (`{ hidden: boolean }`) — the
 * app's counterpart of the web's privacy setting "Hide me from leaderboards".
 * Scores are still recorded either way; the flag only keeps the user's rows
 * off the public rankings. The current value is read from `GET /me`
 * (`hiddenFromLeaderboard`).
 *
 * - 400 `invalid_input` — `hidden` is missing or not a boolean.
 * - 409 `username_required` — no profile row yet, so nothing to set (such a
 *   user is not drawn on any leaderboard).
 */
export async function POST(request: Request) {
  return withMobileErrors('leaderboard-visibility', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request);
    const hidden =
      typeof body === 'object' && body !== null && 'hidden' in body
        ? (body as { hidden: unknown }).hidden
        : undefined;
    if (typeof hidden !== 'boolean') return mobileError('invalid_input', 400);
    const written = await writeLeaderboardHidden(auth.user.id, hidden);
    if (!written) return mobileError('username_required', 409);
    return mobileJson({ hiddenFromLeaderboard: hidden });
  });
}

export const OPTIONS = mobilePreflight;
