import type { SupabaseClient } from '@supabase/supabase-js';

/** The public Storage bucket holding user avatars. */
export const AVATAR_BUCKET = 'avatars' as const;

/**
 * Canonical object path for a user's avatar.
 *
 * One object per user, always the same name, so an upload overwrites in place
 * and the public URL never changes (the `?t=` query the upload route appends
 * is what busts the CDN copy).
 */
export function avatarFilePath(userId: string): string {
  return `${userId}/avatar.webp`;
}

/**
 * The Storage object a stored avatar URL points at, as a path inside
 * {@link AVATAR_BUCKET}, or `null` when the URL does not name a file directly
 * in the user's own avatar folder.
 *
 * The URL, not {@link avatarFilePath}, is what says where the shown image is:
 * avatars uploaded before the fixed `avatar.webp` name still live at
 * `avatar.png` / `avatar.jpg`, and their profiles keep pointing there until
 * the member uploads again. Reading the canonical path for those finds no
 * object at all.
 *
 * Only a file directly under `<userId>/` is accepted, so a URL naming another
 * member's folder or a nested path is never read on this user's behalf. The
 * query (`?t=`, the CDN cache-buster) is not part of the object's name.
 */
export function avatarObjectPathFromUrl(userId: string, avatarUrl: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(avatarUrl).pathname;
  } catch {
    return null;
  }
  const folder = `/${AVATAR_BUCKET}/${userId}/`;
  const at = pathname.lastIndexOf(folder);
  if (at === -1) return null;
  let fileName: string;
  try {
    fileName = decodeURIComponent(pathname.slice(at + folder.length));
  } catch {
    return null;
  }
  if (fileName === '' || fileName.includes('/')) return null;
  return `${userId}/${fileName}`;
}

/**
 * Removes every object under the user's avatar folder, not just
 * {@link avatarFilePath}.
 *
 * The fixed `avatar.webp` name is a later convention: earlier uploads stored
 * the original extension (`avatar.png`, `avatar.jpg`), so a folder can still
 * hold objects the canonical path does not name. Deleting only the canonical
 * path would leave those behind forever — invisible to the user, still billed,
 * and still publicly readable through the bucket's `select` policy even after
 * the profile stops pointing at them. Listing first is what makes the removal
 * exhaustive.
 *
 * Best-effort by design: every caller (avatar delete, avatar re-upload,
 * account deletion) has already committed, or is about to commit, the
 * authoritative change in Postgres. A leftover object nothing references is
 * harmless next to failing the operation the user actually asked for, so
 * Storage errors are swallowed rather than propagated.
 *
 * Every caller passes the service-role client: client roles hold no policy on
 * the avatars bucket, so neither the listing nor the delete would see
 * anything through a user's session. The folder is the caller's own user id,
 * resolved on the server, which is what scopes the removal.
 */
export async function removeAllAvatarFiles(client: SupabaseClient, userId: string): Promise<void> {
  try {
    const { data: existingFiles } = await client.storage.from(AVATAR_BUCKET).list(userId);
    if (existingFiles?.length) {
      await client.storage
        .from(AVATAR_BUCKET)
        .remove(existingFiles.map((file) => `${userId}/${file.name}`));
    }
  } catch (err) {
    console.warn(`Failed to remove avatar files for user ${userId}:`, err);
  }
}
