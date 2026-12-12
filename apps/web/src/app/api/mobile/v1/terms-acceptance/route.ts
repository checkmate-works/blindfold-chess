import type {
  MobileTermsAcceptance,
  MobileTermsAcceptanceRequest,
} from '@blindfold-chess/features/mobile-api';

import { userHasProfile } from '@/lib/auth';
import { CURRENT_TERMS_VERSION, TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';
import { hasAcceptedCurrentTerms, recordTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { appPlatformOf } from '@/lib/users/signup-platform';

export const dynamic = 'force-dynamic';

/** The `termsVersion` field of the body, untyped: the core rejects anything but the current version. */
function readTermsVersion(body: unknown): unknown {
  if (typeof body !== 'object' || body === null) return undefined;
  return (body as Partial<Record<keyof MobileTermsAcceptanceRequest, unknown>>).termsVersion;
}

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
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.acceptTerms });
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);
    const termsVersion = readTermsVersion(await readJsonBody(request));
    const outcome = await recordTermsAcceptance(auth.user.id, termsVersion, appPlatformOf(request));
    if (outcome === 'versionMismatch') return mobileError(TERMS_VERSION_MISMATCH_ERROR, 409);
    const body: MobileTermsAcceptance = { currentVersion: CURRENT_TERMS_VERSION, accepted: true };
    return mobileJson(body);
  });
}

export const OPTIONS = mobilePreflight;
