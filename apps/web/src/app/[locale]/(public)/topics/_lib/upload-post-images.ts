/**
 * Client helper for the 2-step image-attachment flow.
 *
 * Once a post (or reply) exists, each selected image is POSTed
 * sequentially to `/api/posts/[id]/images` (multipart `file` field).
 * Sequential — not parallel — so the per-post 3-image cap enforced by
 * the BEFORE INSERT trigger is hit deterministically and a partial
 * failure leaves a predictable prefix of images attached.
 *
 * Returns the first failure (if any). The post itself is already
 * persisted by the time this runs, so a failure degrades gracefully to
 * a text-only comment plus whatever images uploaded before the error —
 * the caller surfaces the error key (through `resolvePostFormError`) but
 * does not roll back the post.
 *
 * Failures are reported to Sentry with the HTTP status, the server's raw
 * error code, and the file's metadata (type / size — never the bytes), so a
 * production "could not attach" can be diagnosed to its exact cause (wrong
 * format reaching the server, oversized file, network error, …) without
 * relying on the user relaying an on-screen message.
 */
import * as Sentry from '@sentry/nextjs';

import { readApiError } from '@/lib/http/read-api-error';

const UPLOAD_FAILED = 'attachment.image.error.uploadFailed';

/**
 * The message key of each code `/api/posts/[id]/images` answers about the
 * image itself, so a failure names its reason (wrong format, too large, …).
 * Any other code is about the post or the viewer (deleted, rate limited, …)
 * and is handed on as it is, for the caller's own namespace to word.
 */
const IMAGE_ERROR_KEYS: Readonly<Record<string, string | undefined>> = {
  file_required: 'attachment.image.error.fileRequired',
  invalid_file_type: 'attachment.image.error.invalidFileType',
  file_too_large: 'attachment.image.error.fileTooLarge',
  image_too_large: 'attachment.image.error.imageTooLarge',
  animated_image_not_supported: 'attachment.image.error.animatedImageNotSupported',
  too_many_images: 'attachment.image.error.tooManyImages',
  invalid_image: 'attachment.image.error.invalidImage',
  image_processing_failed: 'attachment.image.error.invalidImage',
  upload_failed: UPLOAD_FAILED,
  insert_failed: UPLOAD_FAILED,
};

export type UploadPostImagesResult = { ok: true } | { ok: false; error: string };

export async function uploadPostImages(
  postId: string,
  files: readonly File[]
): Promise<UploadPostImagesResult> {
  for (const file of files) {
    const fileMeta = { name: file.name, type: file.type, size: file.size };
    const fd = new FormData();
    fd.set('file', file);
    let res: Response;
    try {
      res = await fetch(`/api/posts/${postId}/images`, {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
      });
    } catch (err) {
      Sentry.captureException(err, {
        tags: { feature: 'post-image-upload', phase: 'network' },
        extra: { postId, file: fileMeta },
      });
      return { ok: false, error: UPLOAD_FAILED };
    }
    if (!res.ok) {
      const serverError = await readApiError(res);
      Sentry.captureMessage('post-image-upload-rejected', {
        level: 'error',
        tags: { feature: 'post-image-upload', phase: 'server', status: String(res.status) },
        extra: { postId, status: res.status, serverError: serverError ?? null, file: fileMeta },
      });
      if (serverError === undefined) return { ok: false, error: UPLOAD_FAILED };
      return { ok: false, error: IMAGE_ERROR_KEYS[serverError] ?? serverError };
    }
  }
  return { ok: true };
}
