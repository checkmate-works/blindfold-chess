import { NextResponse } from 'next/server';

import 'server-only';

import { validateImageBinarySignature } from '@/lib/images/binary-signature';
import {
  AnimatedImageNotSupportedError,
  isWithinMegapixelCap,
  normalizePostImageBuffer,
  probeImageDimensions,
} from '@/lib/post-images/sharp-helpers';
import {
  POST_IMAGES_ALLOWED_MIME_TYPES,
  POST_IMAGES_MAX_FILE_SIZE,
  isAllowedPostImageMimeType,
} from '@/lib/post-images/validation';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * The checks an image from a member goes through before it is stored, shared
 * by the topic-post and the member-article upload routes. A check missing
 * from one of them would be a file-upload hole that nothing about the route
 * makes visible. Who may upload, to what, how many, and where the result is
 * stored stay with each route.
 */

/**
 * The 413 for a body whose `Content-Length` is over twice the file cap, or
 * `null`. Called before `formData()` so that an oversized body is refused
 * unread. The multipart envelope adds a few KB to the file; doubling the cap
 * leaves room for it.
 */
export function refuseOversizedImageRequest(request: Request): NextResponse | null {
  const contentLength = request.headers.get('content-length');
  if (contentLength === null) return null;
  const lengthNumber = Number.parseInt(contentLength, 10);
  return Number.isFinite(lengthNumber) && lengthNumber > POST_IMAGES_MAX_FILE_SIZE * 2
    ? NextResponse.json({ error: 'file_too_large' }, { status: 413 })
    : null;
}

/** How a route's failures are named in Sentry. */
export type ImageUploadReport = {
  /** The bracketed prefix of the message, e.g. `post-images`. */
  label: string;
  /** The `feature` tag. */
  feature: string;
  /** What the image was for, e.g. `{ postId }`. */
  extra: Record<string, unknown>;
};

export type ProcessedImageUpload =
  | { error: NextResponse }
  | {
      error?: undefined;
      formData: FormData;
      /** The dimensions as uploaded; the re-encoded image's can differ. */
      probe: Awaited<ReturnType<typeof probeImageDimensions>>;
      /** The bytes to store: always WebP (`POST_IMAGE_OUTPUT_MIME`). */
      processedBuffer: Buffer;
    };

/**
 * Reads the `file` field and turns it into the bytes to store, or `{ error }`
 * with the response to send. In order: the MIME allow-list, the size cap, the
 * magic bytes against the claimed type, the dimensions (undecodable and
 * animated images are refused, then those over 50 MP), and one Sharp pass
 * that orients, resizes and re-encodes, so what is stored carries no EXIF.
 */
export async function processImageUpload(
  request: Request,
  report: ImageUploadReport
): Promise<ProcessedImageUpload> {
  const refuse = (body: Record<string, unknown>, status: number) => ({
    error: NextResponse.json(body, { status }),
  });

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return refuse({ error: 'invalid_form_data' }, 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) return refuse({ error: 'file_required' }, 400);

  if (!isAllowedPostImageMimeType(file.type)) {
    return refuse({ error: 'invalid_file_type', accepted: POST_IMAGES_ALLOWED_MIME_TYPES }, 400);
  }
  if (file.size <= 0 || file.size > POST_IMAGES_MAX_FILE_SIZE) {
    return refuse({ error: 'file_too_large' }, 413);
  }

  const arrayBuffer = await file.arrayBuffer();
  if (!validateImageBinarySignature(arrayBuffer, file.type)) {
    return refuse({ error: 'invalid_file_type' }, 400);
  }

  const capture = (err: unknown, failure: string, phase: string) =>
    captureError(err, `[${report.label}] ${failure}`, {
      tags: { feature: report.feature, phase },
      extra: { ...report.extra, contentType: file.type, fileSize: file.size },
    });

  let probe;
  try {
    probe = await probeImageDimensions(arrayBuffer);
  } catch (err) {
    if (err instanceof AnimatedImageNotSupportedError) {
      return refuse({ error: 'animated_image_not_supported' }, 400);
    }
    // Sharp could not decode the uploaded bytes. Capture the real exception so
    // a client-converted image that the server can't read is diagnosable.
    capture(err, 'image_probe_failed', 'probe');
    return refuse({ error: 'invalid_image' }, 400);
  }
  if (!isWithinMegapixelCap(probe)) return refuse({ error: 'image_too_large' }, 400);

  try {
    const processedBuffer = await normalizePostImageBuffer({
      buffer: arrayBuffer,
      contentType: file.type,
    });
    return { formData, probe, processedBuffer };
  } catch (err) {
    capture(err, 'image_processing_failed', 'process');
    return refuse({ error: 'image_processing_failed' }, 500);
  }
}
