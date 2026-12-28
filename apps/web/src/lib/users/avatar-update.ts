import { eq } from 'drizzle-orm';
import 'server-only';
import sharp from 'sharp';

import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { db, profiles } from '@/lib/db';
import { SHARP_DECODE_OPTIONS } from '@/lib/images/sharp-options';
import { captureError } from '@/lib/sentry/capture-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { logActivityEvent } from '@/lib/users/activity-log';
import {
  AvatarCheckBudgetExhaustedError,
  type AvatarCheckResult,
  checkAvatarImage,
} from '@/lib/users/avatar-check';
import { AVATAR_BUCKET, avatarFilePath, removeAllAvatarFiles } from '@/lib/users/avatar-storage';

/**
 * Pre-resize dimensions for stored avatars. 256×256 covers retina up to a
 * 128 px display, which is well above the largest spot we render an avatar
 * (currently the 64 px `lg` UserAvatar variant). Storing a fixed-size WebP
 * lets the avatar image be served `unoptimized` on the client, eliminating
 * Vercel Image Optimization Transformation usage for user avatars.
 */
const AVATAR_PIXEL_SIZE = 256;
const AVATAR_WEBP_QUALITY = 85;
/**
 * Quality of the JPEG copy sent to the content check. It is never stored or
 * shown; high enough that compression artefacts do not change what the
 * check sees in a 256 px image.
 */
const AVATAR_CHECK_JPEG_QUALITY = 90;

/**
 * `rateLimited` is the member's daily allowance of content checks
 * (`RATE_LIMITS.checkAvatar`), reported with the same code as the routes'
 * own upload limit so clients need no new handling for it.
 */
export type ReplaceAvatarError =
  'invalid_file_type' | 'upload_failed' | 'image_rejected' | 'check_unavailable' | 'rateLimited';

export type ReplaceAvatarResult = { avatarUrl: string } | { error: ReplaceAvatarError };

/**
 * HTTP status for each `replaceAvatar` error, shared by the web and the app
 * routes so the two answer a refused upload alike: a rejected image or a bad
 * file is the client's (400), a check that could not run is a temporary
 * outage the client may retry (503), a spent allowance is 429, and only a
 * failed Storage write is the server's fault (500).
 */
export const REPLACE_AVATAR_ERROR_STATUS: Record<ReplaceAvatarError, number> = {
  invalid_file_type: 400,
  image_rejected: 400,
  check_unavailable: 503,
  rateLimited: 429,
  upload_failed: 500,
};

/**
 * Stores `buffer` as the user's avatar and points `profiles.avatar_url` at it.
 * The bytes must already have passed `parseImageUpload` (allow-list, size cap,
 * magic bytes); this owns what happens after the gate, so the web's
 * `/api/profile/avatar` and the app's `/api/mobile/v1/avatar` cannot drift in
 * how an avatar is processed, checked, stored or cache-busted.
 *
 * @design Nothing is stored unless the content check passed or is unconfigured
 * The processed image is checked (`checkAvatarImage`) before anything in
 * Storage is touched, so a refused upload also leaves the current avatar in
 * place.
 * - `flagged` → `image_rejected`; nothing stored, the rejection logged.
 * - The check failed, timed out or hit the site-wide budget →
 *   `check_unavailable`; nothing stored. Storing it unchecked instead would
 *   put an unchecked image at the same Storage path as the previous, checked
 *   one, where a cached copy of the old URL could serve it as if it had
 *   passed.
 * - `unconfigured` (a production deployment missing the check's AWS
 *   configuration, already warned about in Sentry) → stored, with both check
 *   columns NULL, i.e. unchecked; the hourly cron judges it once the
 *   configuration is in place. Local development and Preview never reach
 *   this: there a stub answers `passed`, `flagged` or throws, as
 *   `AVATAR_CHECK_STUB` chooses, and the outcome follows the cases above.
 * - `passed` → stored, and the same UPDATE records the verdict against the
 *   new URL (`avatar_check_url`, `avatar_check_verdict`).
 */
export async function replaceAvatar(
  userId: string,
  buffer: ArrayBuffer
): Promise<ReplaceAvatarResult> {
  const images = await processAvatar(buffer);
  if (!images) {
    return { error: 'invalid_file_type' };
  }

  let check: AvatarCheckResult;
  try {
    check = await checkAvatarImage(images.jpeg, { userId });
  } catch (error) {
    // A spent budget was already raised as a Sentry warning by the check;
    // anything else is a fault in the service call.
    if (!(error instanceof AvatarCheckBudgetExhaustedError)) {
      captureError(error, '[replaceAvatar] avatar check failed');
    }
    return { error: 'check_unavailable' };
  }

  if (check.verdict === 'rate_limited') {
    return { error: 'rateLimited' };
  }
  if (check.verdict === 'flagged') {
    // Label names only: the image was never stored and keeping it, or a URL
    // to it, would retain exactly what was refused.
    logActivityEvent({
      userId,
      action: 'reject_avatar',
      targetType: 'user',
      targetId: userId,
      metadata: { labels: check.labels },
    });
    return { error: 'image_rejected' };
  }

  const supabase = createAdminClient();
  const filePath = avatarFilePath(userId);

  // Clear the folder before writing. `upsert` alone only replaces the object
  // at `filePath`; avatars uploaded before the fixed-name convention carry
  // the source extension and would survive untouched.
  await removeAllAvatarFiles(supabase, userId);

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(filePath, images.webp, {
      contentType: 'image/webp',
      upsert: true,
    });

  if (uploadError) {
    return { error: 'upload_failed' };
  }

  const { data: urlData } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(filePath);

  // Append timestamp to bust cache when avatar is updated
  const avatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;

  const passed = check.verdict === 'passed';
  const [updated] = await db
    .update(profiles)
    .set({
      avatarUrl,
      avatarCheckUrl: passed ? avatarUrl : null,
      avatarCheckVerdict: passed ? 'passed' : null,
      avatarCheckLabels: null,
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, userId))
    .returning({ username: profiles.username });

  // The avatar is part of the cached public-profile row (`profileCacheTag`),
  // so a new upload has to expire it — the cache-busting `?t=` on the URL only
  // helps once the new URL is actually served. Leaderboard rows cache the
  // avatar too; an expired row also stops pointing at the replaced image.
  if (updated) {
    expireProfileCache(updated.username);
    expireLeaderboards();
  }

  return { avatarUrl };
}

/**
 * Decodes, orients and square-crops the upload once, then encodes those same
 * pixels twice: WebP to store and show, JPEG for the content check (which
 * does not accept WebP). Encoding one decoded result, rather than running the
 * pipeline per format, is what guarantees the image shown is the image
 * judged. Returns null when the input cannot be decoded.
 *
 * `.rotate()` bakes in EXIF orientation, and neither encode carries metadata
 * over (Sharp's default without `.withMetadata()`), so all EXIF / GPS data is
 * dropped. `failOn: 'error'` rejects malformed input early, and `pages: 1`
 * caps decode memory so a crafted animated WebP cannot blow up libvips.
 * `limitInputPixels` rejects a decompression bomb (a highly compressible
 * huge-dimension image that sits under the 2 MB byte cap but would decode to
 * ~GBs) before the full decode — same 50 MP policy the post-image path
 * enforces via its probe.
 *
 * The JPEG is flattened onto white because JPEG has no alpha; the stored
 * WebP keeps its transparency.
 */
async function processAvatar(buffer: ArrayBuffer): Promise<{ webp: Buffer; jpeg: Buffer } | null> {
  try {
    const { data, info } = await sharp(Buffer.from(buffer), SHARP_DECODE_OPTIONS)
      .rotate()
      .resize(AVATAR_PIXEL_SIZE, AVATAR_PIXEL_SIZE, { fit: 'cover' })
      .raw({ depth: 'uchar' })
      .toBuffer({ resolveWithObject: true });
    const pixels = { raw: { width: info.width, height: info.height, channels: info.channels } };
    const [webp, jpeg] = await Promise.all([
      sharp(data, pixels).webp({ quality: AVATAR_WEBP_QUALITY }).toBuffer(),
      sharp(data, pixels)
        .flatten({ background: { r: 255, g: 255, b: 255 } })
        .jpeg({ quality: AVATAR_CHECK_JPEG_QUALITY })
        .toBuffer(),
    ]);
    return { webp, jpeg };
  } catch {
    return null;
  }
}

/**
 * Clears the user's avatar: `profiles.avatar_url` back to NULL and the
 * Storage objects removed, so every surface falls back to the default
 * silhouette.
 *
 * Ordering matters. The row is updated first and Storage second: if the
 * Storage call then fails, what survives is an object nothing references —
 * invisible, and overwritten by the next upload. The reverse order fails the
 * other way, leaving `avatar_url` pointing at a deleted object, which renders
 * as a broken image everywhere an avatar appears until the user uploads again.
 *
 * Succeeds when there is no avatar to remove. A no-op clear and a real one
 * are indistinguishable to the caller by design — the client only knows the
 * avatar it last rendered, which may already be stale, and reporting "nothing
 * to delete" would surface a race as an error for a request whose
 * postcondition ("this user has no avatar") already holds.
 */
export async function clearAvatar(userId: string): Promise<void> {
  const supabase = createAdminClient();

  // The check columns are cleared with the URL. Not needed for correctness
  // (a verdict counts only while its URL equals `avatar_url`), but a verdict
  // about an image that no longer exists is noise.
  const [updated] = await db
    .update(profiles)
    .set({
      avatarUrl: null,
      avatarCheckUrl: null,
      avatarCheckVerdict: null,
      avatarCheckLabels: null,
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, userId))
    .returning({ username: profiles.username });

  if (updated) {
    expireProfileCache(updated.username);
  }
  // Leaderboard rows carry the avatar and are cached for a minute; expire
  // them so a removed picture (including one taken down by Reset profile)
  // leaves the app's leaderboard on the next read, not a minute later.
  expireLeaderboards();

  await removeAllAvatarFiles(supabase, userId);

  // A removal is logged where the upload is not, and the asymmetry is the
  // point: an upload leaves its own evidence (the object, and the URL on the
  // row), while a removal destroys both and leaves the profile
  // indistinguishable from one that never had a picture. Without this entry
  // there would be no record that an image ever existed — the same
  // "overwritten value is unrecoverable" reasoning that puts profile edits in
  // the log. The old URL is deliberately not recorded: the object behind it is
  // gone, so it would preserve nothing but a dead link.
  logActivityEvent({
    userId,
    action: 'delete_avatar',
    targetType: 'user',
    targetId: userId,
  });
}
