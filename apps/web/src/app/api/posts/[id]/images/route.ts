import { NextResponse } from 'next/server';

import { randomUUID } from 'crypto';
import 'server-only';

import { guardApiMutation } from '@/lib/api-mutation-guard';
import { db, postImageAttachments } from '@/lib/db';
import { validateImageBinarySignature } from '@/lib/images/binary-signature';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import {
  AnimatedImageNotSupportedError,
  POST_IMAGE_OUTPUT_MIME,
  isWithinMegapixelCap,
  normalizePostImageBuffer,
  probeImageDimensions,
} from '@/lib/post-images/sharp-helpers';
import {
  POST_IMAGES_ALLOWED_MIME_TYPES,
  POST_IMAGES_BUCKET,
  POST_IMAGES_MAX_FILE_SIZE,
  buildPostImageStoragePath,
  isAllowedPostImageMimeType,
} from '@/lib/post-images/validation';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { captureError } from '@/lib/sentry/capture-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { persistWithUploadRollback } from '@/lib/supabase/persist-with-upload-rollback';
import { loadAuthoredPost } from '@/lib/topic-posts';

/**
 * POST /api/posts/[id]/images
 *
 * Uploads a single image attachment for a topic post. The handler is the
 * authoritative path for image uploads — direct REST writes against
 * `post_image_attachments` are blocked by the table's RLS policy.
 *
 * Defenses, in order:
 *   1. CSRF origin check + auth + rate limit (`guardApiMutation`), then
 *      acceptance of the current terms — an image is content other
 *      members see, so an unaccepted member gets 403 before anything is
 *      read or stored.
 *   2. Pre-parse `Content-Length` ceiling — refuses large bodies before
 *      `formData()` materializes them in memory.
 *   3. Parent post lookup: must exist, must be owned by the caller, must
 *      not be soft-deleted.
 *   4. MIME allow-list (POST_IMAGES_ALLOWED_MIME_TYPES — narrower than the
 *      admin article path, no SVG).
 *   5. Per-file size cap (2 MB).
 *   6. Magic-byte signature check (catches MIME spoofing).
 *   7. Sharp dimension probe + 50 MP cap.
 *   8. Sharp EXIF strip + orientation bake-in (re-encodes the buffer).
 *   9. Storage upload via the service-role client after validation.
 *  10. DB INSERT — the BEFORE INSERT trigger consults the per-post counter
 *      under FOR UPDATE and rejects the 4th image.
 *  11. On DB failure, the **admin** client removes the orphan storage
 *      object.
 *
 * The DB CHECK on `storage_path` (regex pin) and the
 * `post_image_attachments_chk_*` CHECKs are the last line of defense.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardApiMutation(request, RATE_LIMITS.uploadPostImage);
  if ('response' in guard) return guard.response;
  const { user } = guard;

  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return NextResponse.json(termsError, { status: 403 });

  // Pre-parse Content-Length ceiling — reject before formData() reads.
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    const lengthNumber = Number.parseInt(contentLength, 10);
    if (Number.isFinite(lengthNumber) && lengthNumber > POST_IMAGES_MAX_FILE_SIZE * 2) {
      // Multipart envelope adds ~few KB of overhead to the raw file size.
      // Doubling the cap as the request-level ceiling leaves comfortable
      // headroom while still blocking obviously oversized uploads from
      // ever being parsed.
      return NextResponse.json({ error: 'file_too_large' }, { status: 413 });
    }
  }

  const { id: postId } = await params;

  // Parent-post existence + ownership + not soft-deleted.
  const lookup = await loadAuthoredPost(postId, user.id);
  if ('error' in lookup) {
    if (lookup.error === 'unauthorized') {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }
    if (lookup.error === 'alreadyDeleted') {
      return NextResponse.json({ error: 'post_deleted' }, { status: 410 });
    }
    return NextResponse.json({ error: 'post_not_found' }, { status: 404 });
  }

  // FormData parse is bounded by the Content-Length ceiling above.
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'invalid_form_data' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'file_required' }, { status: 400 });
  }

  if (!isAllowedPostImageMimeType(file.type)) {
    return NextResponse.json(
      {
        error: 'invalid_file_type',
        accepted: POST_IMAGES_ALLOWED_MIME_TYPES,
      },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > POST_IMAGES_MAX_FILE_SIZE) {
    return NextResponse.json({ error: 'file_too_large' }, { status: 413 });
  }

  const arrayBuffer = await file.arrayBuffer();

  if (!validateImageBinarySignature(arrayBuffer, file.type)) {
    return NextResponse.json({ error: 'invalid_file_type' }, { status: 400 });
  }

  // Sharp probe (dimensions + 50 MP cap + animated reject).
  let probe;
  try {
    probe = await probeImageDimensions(arrayBuffer);
  } catch (err) {
    if (err instanceof AnimatedImageNotSupportedError) {
      return NextResponse.json({ error: 'animated_image_not_supported' }, { status: 400 });
    }
    // Sharp could not decode the uploaded bytes. Capture the real exception so
    // a client-converted image that the server can't read is diagnosable.
    captureError(err, '[post-images] image_probe_failed', {
      tags: { feature: 'post-image-upload', phase: 'probe' },
      extra: { postId, contentType: file.type, fileSize: file.size },
    });
    return NextResponse.json({ error: 'invalid_image' }, { status: 400 });
  }
  if (!isWithinMegapixelCap(probe)) {
    return NextResponse.json({ error: 'image_too_large' }, { status: 400 });
  }

  // Orient → resize → strip in one Sharp pass. Persisted bytes carry no
  // GPS / EXIF, and the long-edge cap eliminates Vercel Image Optimization
  // transformations: the output buffer is what every viewer downloads.
  let processedBuffer: Buffer;
  try {
    processedBuffer = await normalizePostImageBuffer({
      buffer: arrayBuffer,
      contentType: file.type,
    });
  } catch (err) {
    captureError(err, '[post-images] image_processing_failed', {
      tags: { feature: 'post-image-upload', phase: 'process' },
      extra: { postId, contentType: file.type, fileSize: file.size },
    });
    return NextResponse.json({ error: 'image_processing_failed' }, { status: 500 });
  }

  // Re-probe the processed buffer because rotation can swap dimensions
  // (portrait orientation) and the resize step caps the long edge to
  // POST_IMAGE_MAX_LONG_EDGE. Falls back to the original probe if re-probe
  // fails.
  const finalDimensions = await probeImageDimensions(processedBuffer).catch(() => probe);
  if (!isWithinMegapixelCap(finalDimensions)) {
    return NextResponse.json({ error: 'image_too_large' }, { status: 400 });
  }

  const altText =
    typeof formData.get('altText') === 'string'
      ? (formData.get('altText') as string).slice(0, 255) || null
      : null;

  // The processed buffer is always WebP (normalizePostImageBuffer
  // transcodes every input), so the stored object's extension, upload
  // content-type, and DB row all use POST_IMAGE_OUTPUT_MIME — NOT the
  // uploaded file.type, which only gates the *input* validation above.
  const storagePath = buildPostImageStoragePath({
    userId: user.id,
    postId,
    randomUuid: randomUUID(),
    contentType: POST_IMAGE_OUTPUT_MIME,
  });

  // Direct session writes are disabled. Ownership and file validation above
  // must succeed before the service-role client stores the processed bytes.
  const storageClient = createAdminClient();
  const { error: uploadError } = await storageClient.storage
    .from(POST_IMAGES_BUCKET)
    .upload(storagePath, processedBuffer, {
      contentType: POST_IMAGE_OUTPUT_MIME,
      upsert: false,
    });

  if (uploadError) {
    captureError(uploadError, '[post-images] upload_failed', {
      tags: { feature: 'post-image-upload', phase: 'upload' },
      extra: {
        postId,
        storagePath,
        bucket: POST_IMAGES_BUCKET,
        processedBytes: processedBuffer.byteLength,
      },
    });
    return NextResponse.json({ error: 'upload_failed' }, { status: 500 });
  }

  const persistence = await persistWithUploadRollback({
    persist: async () => {
      const [inserted] = await db
        .insert(postImageAttachments)
        .values({
          postId,
          storagePath,
          contentType: POST_IMAGE_OUTPUT_MIME,
          fileSize: processedBuffer.byteLength,
          width: finalDimensions.width,
          height: finalDimensions.height,
          altText,
        })
        .returning();
      return inserted;
    },
    // Remove the upload if the attachment cannot be persisted.
    rollback: () => storageClient.storage.from(POST_IMAGES_BUCKET).remove([storagePath]),
  });
  if (!persistence.ok) {
    // DB rejected the insert — could be the per-post cap trigger
    // ('post_image_count_exceeded'), a CHECK violation, or anything else.
    const message = persistence.error instanceof Error ? persistence.error.message : '';
    if (message.includes('post_image_count_exceeded')) {
      return NextResponse.json({ error: 'too_many_images' }, { status: 409 });
    }
    captureError(persistence.error, '[post-images] insert_failed', {
      tags: { feature: 'post-image-upload', phase: 'insert' },
      extra: { postId, storagePath },
    });
    return NextResponse.json({ error: 'insert_failed' }, { status: 500 });
  }

  const inserted = persistence.value;
  const { data: urlData } = storageClient.storage
    .from(POST_IMAGES_BUCKET)
    .getPublicUrl(storagePath);

  // Explicit response shape: do NOT spread `inserted` directly. Spreading
  // would leak every column from `post_image_attachments` (including any
  // future internal columns like soft-delete flags or moderation hints)
  // into a public API contract by accident. The fields below are the
  // subset clients actually need.
  //
  // `storagePath` is intentionally OMITTED — the client only needs
  // `publicUrl` (already derived from the path), and exposing the raw
  // storage path leaks the path-construction scheme to anyone with a
  // valid auth session. The path layout is pinned by a DB CHECK.
  return NextResponse.json(
    {
      id: inserted.id,
      postId: inserted.postId,
      contentType: inserted.contentType,
      fileSize: inserted.fileSize,
      width: inserted.width,
      height: inserted.height,
      altText: inserted.altText,
      displayOrder: inserted.displayOrder,
      createdAt: inserted.createdAt,
      publicUrl: urlData.publicUrl,
    },
    { status: 201 }
  );
}
