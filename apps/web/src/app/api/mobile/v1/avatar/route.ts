import { parseImageUpload } from '@/lib/images/parse-upload';
import { ALLOWED_IMAGE_MIME_TYPES, AVATAR_MAX_FILE_SIZE } from '@/lib/images/policy';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { REPLACE_AVATAR_ERROR_STATUS, clearAvatar, replaceAvatar } from '@/lib/users/avatar-update';

/**
 * Replaces the signed-in user's avatar — the app's counterpart of the web's
 * `POST /api/profile/avatar`: a multipart `file` field through the same
 * upload gate (`parseImageUpload`, the web's allow-list and 2 MB cap), the
 * same processing and content check (`replaceAvatar`) and the same per-user
 * rate limit. Error codes and statuses are the web route's (`file_required`,
 * `invalid_file_type`, `file_too_large`, 400 `image_rejected`, 503
 * `check_unavailable`, 429 `rateLimited`, 500 `upload_failed`); the body is
 * `{ avatarUrl }`.
 *
 * Like the web route, it answers 403 `TERMS_ACCEPTANCE_REQUIRED_ERROR` until the
 * user has accepted the current terms, before reading the upload.
 */
export async function POST(request: Request) {
  return withMobileErrors('avatar', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.uploadAvatar });
    if (!auth.ok) return auth.response;

    // The avatar is shown to other members, so setting it needs the current
    // terms. Clearing it (DELETE) publishes nothing and stays ungated.
    const termsError = await requireCurrentTermsAcceptance(auth.user.id);
    if (termsError) return mobileError(termsError.error, 403);

    const upload = await parseImageUpload(request, {
      allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      maxFileSize: AVATAR_MAX_FILE_SIZE,
    });
    if (upload.error) {
      // The gate answers with the web's plain JSON; re-emit it with the
      // mobile API's headers (no-store, CORS for the Expo web preview).
      const body = (await upload.error.json()) as { error: string };
      return mobileError(body.error, upload.error.status);
    }

    const result = await replaceAvatar(auth.user.id, upload.buffer);
    if ('error' in result) {
      return mobileError(result.error, REPLACE_AVATAR_ERROR_STATUS[result.error]);
    }
    return mobileJson({ avatarUrl: result.avatarUrl });
  });
}

/** Clears the signed-in user's avatar (`clearAvatar`); succeeds when there is none. */
export async function DELETE(request: Request) {
  return withMobileErrors('avatar', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.deleteAvatar });
    if (!auth.ok) return auth.response;
    await clearAvatar(auth.user.id);
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
