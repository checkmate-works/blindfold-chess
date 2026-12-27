import type {
  MobileTermsAcceptance,
  MobileTermsAcceptanceRequest,
} from '@blindfold-chess/features/mobile-api';

import { CURRENT_TERMS_VERSION, TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';
import { hasAcceptedCurrentTerms, recordTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonObject,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { appPlatformOf } from '@/lib/users/signup-platform';

export const dynamic = 'force-dynamic';

/**
 * `{ currentVersion, accepted }` ({@link MobileTermsAcceptance}): the terms
 * version the app should show, and whether the member has accepted it.
 * Answers for a banned account too, like `GET /me`: it only reads, and the
 * app can still show a banned member the terms they were held to.
 *
 * The app's registration form reads `currentVersion` here to show and send
 * with the username (`POST /username`). `accepted` and the `POST` below are
 * for asking a registered member again: nothing asks today, since every
 * member leaves registration with an acceptance, but raising
 * `CURRENT_TERMS_VERSION` needs a screen that does (see its TSDoc).
 */
export async function GET(request: Request) {
  return withMobileErrors('terms-acceptance', async () => {
    const auth = await authorizeMobileRequest(request, { allowBanned: true });
    if (!auth.ok) return auth.response;
    const body: MobileTermsAcceptance = {
      currentVersion: CURRENT_TERMS_VERSION,
      accepted: await hasAcceptedCurrentTerms(auth.user.id),
    };
    return mobileJson(body);
  });
}

/**
 * Records that the member accepted the terms version the app showed
 * (`{ termsVersion }`, {@link MobileTermsAcceptanceRequest}), and answers like
 * `GET`.
 *
 * - 403 `profileRequired` — no username yet; registration records its own
 *   acceptance (`POST /username` with `acceptedTermsVersion`).
 * - 409 `termsVersionMismatch` — the version shown is no longer current
 *   (a new version was deployed between the app's GET and this POST).
 *   Nothing is recorded; the app fetches the current version and shows it.
 *
 * Accepting the same version twice is harmless and answers 200.
 */
export async function POST(request: Request) {
  return withMobileErrors('terms-acceptance', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.acceptTerms });
    if (!auth.ok) return auth.response;
    const body = await readJsonObject<keyof MobileTermsAcceptanceRequest>(request);
    const outcome = await recordTermsAcceptance(
      auth.user.id,
      // Untyped: the core rejects anything but the current version.
      body?.termsVersion,
      appPlatformOf(request)
    );
    if (outcome === 'versionMismatch') return mobileError(TERMS_VERSION_MISMATCH_ERROR, 409);
    return mobileJson({
      currentVersion: CURRENT_TERMS_VERSION,
      accepted: true,
    } satisfies MobileTermsAcceptance);
  });
}

export const OPTIONS = mobilePreflight;
