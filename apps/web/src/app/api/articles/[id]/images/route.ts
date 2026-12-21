import { NextResponse } from 'next/server';

import { ARTICLE_IMAGES_BUCKET } from '@/app/api/admin/articles/[id]/images/image-validation';
import { randomUUID } from 'crypto';
import { and, count, eq } from 'drizzle-orm';
import 'server-only';

import { guardApiMutation } from '@/lib/api-mutation-guard';
import { canWriteMemberArticles } from '@/lib/articles/access';
import { ARTICLE_STATUS_REMOVED, MAX_IMAGES_PER_MEMBER_ARTICLE } from '@/lib/articles/constants';
import { articleImages, articles, db } from '@/lib/db';
import { validateImageBinarySignature } from '@/lib/images/binary-signature';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import {
  AnimatedImageNotSupportedError,
  POST_IMAGE_OUTPUT_EXTENSION,
  POST_IMAGE_OUTPUT_MIME,
  isWithinMegapixelCap,
  normalizePostImageBuffer,
  probeImageDimensions,
} from '@/lib/post-images/sharp-helpers';
import {
  POST_IMAGES_ALLOWED_MIME_TYPES,
  POST_IMAGES_MAX_FILE_SIZE,
  isAllowedPostImageMimeType,
} from '@/lib/post-images/validation';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { captureError } from '@/lib/sentry/capture-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { persistWithUploadRollback } from '@/lib/supabase/persist-with-upload-rollback';
import { isValidUUID } from '@/lib/validations/uuid';

/**
 * POST /api/articles/[id]/images
 *
 * Member Article Image Upload (会員記事の画像アップロード): adds one image to
 * a member article (会員記事) the caller wrote. There is no DELETE: an image
 * leaves with its article, whose deletion cascades the `article_images` rows
 * and removes the Storage objects.
 *
 * @design Storage and validation
 * The image goes to the `article-images` bucket at
 * `${articleId}/${randomUUID}.webp` and gets a row in `article_images`, so
 * the table and bucket the editorial articles already use serve member
 * articles unchanged. Validation and conversion are the topic-post image
 * parts, not the admin article parts: 2 MB per file, JPEG / PNG / WebP only,
 * a magic-byte check against the claimed type, a 50 MP cap, animated images
 * refused, and every image re-encoded to WebP with EXIF stripped. The admin
 * parts allow 5 MB and store the original format, which is fine for staff
 * but too loose for content any member can upload. An article holds at most
 * `MAX_IMAGES_PER_MEMBER_ARTICLE` (20) images.
 *
 * @design Who may upload
 * Only a member `canWriteMemberArticles` admits, only to an article whose
 * `origin` is `'member'` and whose `author_id` is the caller. Someone else's
 * article, an editorial article and a malformed id all answer 404
 * `article_not_found`, so the endpoint does not reveal which ids exist. An
 * article an admin took down (`status = 'removed'`) answers 403 `removed`:
 * its author can see it is removed, and it must not grow while it is.
 *
 * @design The image cap is checked without a lock
 * The count of `article_images` is read without locking the article, so
 * concurrent uploads can each see 19 and together pass 20 by a few. That is
 * accepted: the per-member rate limit (`uploadMemberArticleImage`, 20 per 10
 * minutes) bounds how far over it can go, and an extra image costs only a
 * little storage. Posts enforce their cap with a `FOR UPDATE` trigger on
 * `post_image_attachments`; that is not repeated here because the editorial
 * path shares `article_images` and must not be capped.
 *
 * Defenses, in order:
 *   1. CSRF origin check + auth + ban + rate limit (`guardApiMutation`), then
 *      acceptance of the current terms (403).
 *   2. `canWriteMemberArticles` (403 `not_available`), then a `Content-Length`
 *      ceiling of twice the file cap so an oversized body is refused before
 *      `formData()` reads it (413).
 *   3. The article: the caller's own member article (404), not removed (403).
 *   4. The image count (409 `too_many_images`).
 *   5. MIME allow-list, size, signature, dimensions, animation, re-encode.
 *   6. Storage upload with the service-role client, after all of the above:
 *      the bucket has no write policy for session clients.
 *   7. The row insert; on failure the uploaded object is removed.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardApiMutation(request, RATE_LIMITS.uploadMemberArticleImage);
  if ('response' in guard) return guard.response;
  const { user } = guard;

  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return NextResponse.json(termsError, { status: 403 });

  if (!canWriteMemberArticles(user.id)) {
    return NextResponse.json({ error: 'not_available' }, { status: 403 });
  }

  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    const lengthNumber = Number.parseInt(contentLength, 10);
    // The multipart envelope adds a few KB to the file; twice the file cap
    // leaves room for it while refusing an oversized body unread.
    if (Number.isFinite(lengthNumber) && lengthNumber > POST_IMAGES_MAX_FILE_SIZE * 2) {
      return NextResponse.json({ error: 'file_too_large' }, { status: 413 });
    }
  }

  const { id: articleId } = await params;
  if (!isValidUUID(articleId)) {
    return NextResponse.json({ error: 'article_not_found' }, { status: 404 });
  }

  const [article] = await db
    .select({ status: articles.status })
    .from(articles)
    .where(
      and(eq(articles.id, articleId), eq(articles.origin, 'member'), eq(articles.authorId, user.id))
    )
    .limit(1);
  if (!article) {
    return NextResponse.json({ error: 'article_not_found' }, { status: 404 });
  }
  if (article.status === ARTICLE_STATUS_REMOVED) {
    return NextResponse.json({ error: 'removed' }, { status: 403 });
  }

  const [imageCount] = await db
    .select({ value: count() })
    .from(articleImages)
    .where(eq(articleImages.articleId, articleId));
  if ((imageCount?.value ?? 0) >= MAX_IMAGES_PER_MEMBER_ARTICLE) {
    return NextResponse.json({ error: 'too_many_images' }, { status: 409 });
  }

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
      { error: 'invalid_file_type', accepted: POST_IMAGES_ALLOWED_MIME_TYPES },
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

  let probe;
  try {
    probe = await probeImageDimensions(arrayBuffer);
  } catch (err) {
    if (err instanceof AnimatedImageNotSupportedError) {
      return NextResponse.json({ error: 'animated_image_not_supported' }, { status: 400 });
    }
    captureError(err, '[member-article-images] image_probe_failed', {
      tags: { feature: 'member-article-image-upload', phase: 'probe' },
      extra: { articleId, contentType: file.type, fileSize: file.size },
    });
    return NextResponse.json({ error: 'invalid_image' }, { status: 400 });
  }
  if (!isWithinMegapixelCap(probe)) {
    return NextResponse.json({ error: 'image_too_large' }, { status: 400 });
  }

  let processedBuffer: Buffer;
  try {
    processedBuffer = await normalizePostImageBuffer({
      buffer: arrayBuffer,
      contentType: file.type,
    });
  } catch (err) {
    captureError(err, '[member-article-images] image_processing_failed', {
      tags: { feature: 'member-article-image-upload', phase: 'process' },
      extra: { articleId, contentType: file.type, fileSize: file.size },
    });
    return NextResponse.json({ error: 'image_processing_failed' }, { status: 500 });
  }

  // Every input is re-encoded to WebP, so the path, the upload and the row
  // use the output type, not the uploaded `file.type`.
  const storagePath = `${articleId}/${randomUUID()}.${POST_IMAGE_OUTPUT_EXTENSION}`;

  const storageClient = createAdminClient();
  const bucket = storageClient.storage.from(ARTICLE_IMAGES_BUCKET);
  const { error: uploadError } = await bucket.upload(storagePath, processedBuffer, {
    contentType: POST_IMAGE_OUTPUT_MIME,
    upsert: false,
  });
  if (uploadError) {
    captureError(uploadError, '[member-article-images] upload_failed', {
      tags: { feature: 'member-article-image-upload', phase: 'upload' },
      extra: { articleId, storagePath, processedBytes: processedBuffer.byteLength },
    });
    return NextResponse.json({ error: 'upload_failed' }, { status: 500 });
  }

  const {
    data: { publicUrl },
  } = bucket.getPublicUrl(storagePath);

  const persistence = await persistWithUploadRollback({
    persist: async () => {
      const [inserted] = await db
        .insert(articleImages)
        .values({
          articleId,
          storagePath,
          publicUrl,
          altText: null,
          contentType: POST_IMAGE_OUTPUT_MIME,
          // The re-encoded size, which is what Storage holds.
          fileSize: processedBuffer.byteLength,
        })
        .returning();
      return inserted;
    },
    rollback: () => bucket.remove([storagePath]),
  });
  if (!persistence.ok) {
    captureError(persistence.error, '[member-article-images] insert_failed', {
      tags: { feature: 'member-article-image-upload', phase: 'insert' },
      extra: { articleId, storagePath },
    });
    return NextResponse.json({ error: 'insert_failed' }, { status: 500 });
  }

  // The same shape as the admin article image endpoint, so the editor's
  // upload hook reads `publicUrl` from either.
  return NextResponse.json(persistence.value, { status: 201 });
}
