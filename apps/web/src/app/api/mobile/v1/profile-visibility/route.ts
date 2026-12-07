import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { isProfileVisibility } from '@/lib/users/profile-visibility';
import { writeProfileVisibility } from '@/lib/users/profile-visibility-store';

export const dynamic = 'force-dynamic';

/**
 * Sets the signed-in user's profile visibility (`{ visibility: 'public' |
 * 'private' }`) — the app's counterpart of the web's privacy setting
 * "Private profile". The current value is read from `GET /me`
 * (`profileVisibility`).
 *
 * - 400 `invalid_input` — `visibility` is missing or not a known value.
 * - 409 `username_required` — no profile row yet, so nothing to set (such a
 *   user has no profile page and no name to hide).
 */
export async function POST(request: Request) {
  return withMobileErrors('profile-visibility', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request);
    const visibility =
      typeof body === 'object' && body !== null && 'visibility' in body
        ? (body as { visibility: unknown }).visibility
        : undefined;
    if (!isProfileVisibility(visibility)) return mobileError('invalid_input', 400);
    const written = await writeProfileVisibility(auth.user.id, visibility);
    if (!written) return mobileError('username_required', 409);
    return mobileJson({ profileVisibility: visibility });
  });
}

export const OPTIONS = mobilePreflight;
