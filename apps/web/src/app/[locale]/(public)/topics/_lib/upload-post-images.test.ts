import { createTranslator } from 'next-intl';

import type { TranslatorWithHas } from '@/i18n/translator';
import en from '@/messages/en.json';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolvePostFormError } from './resolve-post-form-error';
import { uploadPostImages } from './upload-post-images';

vi.mock('@sentry/nextjs');

const fetchMock = vi.fn();
const file = new File([new Uint8Array([1])], 'board.png', { type: 'image/png' });

const onError = vi.fn();
const translator = (namespace?: string) =>
  createTranslator({
    locale: 'en',
    messages: en,
    namespace: namespace as never,
    onError,
  }) as unknown as TranslatorWithHas;

/** What a form of `namespace` shows after uploading one image. */
async function messageAfterUpload(namespace: string): Promise<string | null> {
  const result = await uploadPostImages('post-1', [file]);
  return resolvePostFormError(
    result.ok ? undefined : result.error,
    translator(namespace),
    translator()
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const REASONS = [
  ['file_required', 'Choose an image file to upload.'],
  ['invalid_file_type', 'Only JPEG, PNG, and WebP images are accepted.'],
  ['file_too_large', 'Image is too large. The maximum size is 2 MB.'],
  ['image_too_large', 'Image dimensions are too large (50 megapixel cap).'],
  [
    'animated_image_not_supported',
    'Animated images are not supported. Please upload a still image.',
  ],
  ['too_many_images', 'You have reached the 3-image limit for this post.'],
  ['invalid_image', "This image couldn't be processed. Please try a different file."],
  ['image_processing_failed', "This image couldn't be processed. Please try a different file."],
  ['upload_failed', 'Upload failed. Please try again.'],
  ['insert_failed', 'Upload failed. Please try again.'],
] as const;

// A new-post form, and the "Add attachment" button of an existing post.
describe.each([
  ['topics.squares.newPostForm', 'An error occurred. Please try again.'],
  ['topics.addAttachment', 'Could not attach. Please try again.'],
])('the message %s shows when an image is not attached', (namespace, generic) => {
  it.each(REASONS)('names the reason for %s', async (code, message) => {
    fetchMock.mockResolvedValue(Response.json({ error: code }, { status: 400 }));

    expect(await messageAfterUpload(namespace)).toBe(message);
    expect(onError).not.toHaveBeenCalled();
  });

  it('says the upload failed when the server did not answer with a code', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 502 }));
    expect(await messageAfterUpload(namespace)).toBe('Upload failed. Please try again.');

    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await messageAfterUpload(namespace)).toBe('Upload failed. Please try again.');
  });

  it('keeps to the generic message for a code that is not about the image', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'post_deleted' }, { status: 410 }));

    expect(await messageAfterUpload(namespace)).toBe(generic);
  });
});
