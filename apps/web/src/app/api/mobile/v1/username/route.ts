import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { createProfileForUser } from '@/lib/users/create-profile';
import { appPlatformOf } from '@/lib/users/signup-platform';

/** A body field as a string, or undefined when it is absent or not one. */
function stringField(body: unknown, key: string): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Sets the signed-in user's username, once
 * (`{ username, displayName?, country?, profileVisibility? }`) —
 * the app's counterpart of the web's `/mypage/setup-username`. Same
 * validation, name filters and rate limit (`createProfileForUser`); the error
 * codes are the web form's (`username_taken`, `display_name_inappropriate`,
 * …) with status 422. As on the web, a display name left out or blank
 * becomes the username, so an app version that sends only `username` keeps
 * working. `country` is the optional ISO 3166-1 alpha-2 code the web asks
 * for on its onboarding step instead; an unknown code is `invalid_country`.
 * `profileVisibility` (`public` | `private`) is the app's own question, set
 * with the profile so a member who chose private is never public in
 * between; an unknown value is `invalid_profile_visibility`.
 * The platform the app names in `X-App-Platform` is recorded as
 * where the member registered (`appPlatformOf`).
 *
 * `acceptedTermsVersion` is the terms version the app showed and the member
 * agreed to. Unlike the web, it is optional: when it is the current version
 * the acceptance is recorded with the profile; when it is absent or outdated
 * the profile is still created and no acceptance is recorded. App builds
 * already in the stores send no acceptance, so requiring it would break
 * their registration; the app creates no content other members see yet, and
 * the server-side terms gate on every publishing path still applies. Make it
 * required in the same release that adds a consent screen to the app.
 */
export async function POST(request: Request) {
  return withMobileErrors('username', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.setupUsername });
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request);
    const result = await createProfileForUser(
      auth.user.id,
      {
        username: stringField(body, 'username'),
        displayName: stringField(body, 'displayName'),
        country: stringField(body, 'country'),
        acceptedTermsVersion: stringField(body, 'acceptedTermsVersion'),
        profileVisibility: stringField(body, 'profileVisibility'),
      },
      appPlatformOf(request),
      { requireTermsAcceptance: false }
    );
    if ('error' in result) return mobileError(result.error, 422);
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
