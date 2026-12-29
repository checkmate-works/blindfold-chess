import type { ReactElement } from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BasePostForm } from './BasePostForm';
import { ReplyForm } from './ReplyForm';

const { router, showToast } = vi.hoisted(() => ({
  router: { push: vi.fn(), refresh: vi.fn() },
  showToast: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/en' }));
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/lib/positions/ui/MiniBoard');
vi.mock('@/lib/client-images/prepare-image-for-upload', () => ({
  prepareImageForUpload: vi.fn((file: File) => Promise.resolve({ ok: true, value: file })),
}));
vi.mock('next-navigation-guard');
vi.mock('@sentry/nextjs');
// Renders the interpolated values, so that a test sees the reason in a message.
vi.mock('@/i18n/use-safe-translations', () => {
  const t = Object.assign(
    (key: string, values?: Record<string, unknown>) =>
      values ? `${key}(${Object.values(values).join(',')})` : key,
    { has: () => true }
  );
  return { useSafeTranslations: () => t };
});

const fetchMock = vi.fn();
const uploaded = () => Response.json({}, { status: 201 });
const refused = () => Response.json({ error: 'rate_limited' }, { status: 429 });

const createForImages = vi.fn();
const createPlain = vi.fn();
const attachmentActions = { pgn: createPlain, fen: vi.fn(), image: createForImages };

const newPostForm = (
  <BasePostForm
    attachmentActions={attachmentActions}
    translationNamespace="topics.squares.newPostForm"
    imageRedirectPath={(postId) => `/en/posts/${postId}`}
  />
);
const replyForm = (
  <ReplyForm
    locale="en"
    topicKey="e4"
    postId="root-1"
    attachmentActions={attachmentActions}
    i18nNamespace="topics.squares.replies"
  />
);

const contentField = () =>
  document.querySelector<HTMLTextAreaElement>('textarea[name="content"]') as HTMLTextAreaElement;
const submitButton = () =>
  document.querySelector<HTMLButtonElement>('button[type="submit"]') as HTMLButtonElement;

async function attachImages(count: number) {
  fireEvent.click(screen.getByRole('button', { name: /(Add|Edit) attachment/ }));
  fireEvent.click(screen.getByRole('tab', { name: 'Images' }));
  const files = Array.from(
    { length: count },
    (_, i) => new File(['x'], `${i}.png`, { type: 'image/png' })
  );
  await act(async () => {
    fireEvent.change(document.querySelector('#attachmentImageFiles') as HTMLInputElement, {
      target: { files },
    });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
}

/** Submits through React's own form action, whose end resets the form. */
async function submit(content: string) {
  fireEvent.change(contentField(), { target: { value: content } });
  await act(async () => {
    fireEvent.click(submitButton());
  });
  await waitFor(() => expect(submitButton().disabled).toBe(false));
}

async function submitWithImages(form: ReactElement, count = 1) {
  render(form);
  await attachImages(count);
  await submit('look at this');
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  createForImages.mockResolvedValue({ success: true, postId: 'post-1' });
  createPlain.mockResolvedValue({});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a post whose image is refused after the post was created', () => {
  it.each([
    ['new post', newPostForm],
    ['reply', replyForm],
  ])('is not created again by submitting the %s form again', async (_name, form) => {
    fetchMock.mockImplementation(async () => refused());
    await submitWithImages(form);
    await submit('look at this');

    expect(createForImages).toHaveBeenCalledTimes(1);
    // The form was blank again, so the second submit is a post of its own,
    // without the images of the first.
    expect(createPlain).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says so with the reason, and leaves the new-post form for the post', async () => {
    fetchMock.mockImplementation(async () => refused());
    await submitWithImages(newPostForm);

    expect(router.push).toHaveBeenCalledExactlyOnceWith('/en/posts/post-1');
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      'postedWithoutImage(rate_limited)',
      'error',
      expect.anything()
    );
    // A form-level error would read as "not posted".
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the reply in place and returns the reply form to blank', async () => {
    fetchMock.mockImplementation(async () => refused());
    await submitWithImages(replyForm);

    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
    expect(contentField().value).toBe('');
    expect(screen.queryByText('1 image attached.')).toBeNull();
    // The picker inside the modal is blank too, not only the summary.
    fireEvent.click(screen.getByRole('button', { name: 'Add attachment' }));
    expect(screen.queryByAltText('0.png')).toBeNull();
  });

  it('is handled the same when an earlier image was attached', async () => {
    fetchMock.mockResolvedValueOnce(uploaded()).mockResolvedValueOnce(refused());
    await submitWithImages(newPostForm, 3);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/en/posts/post-1');
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});

it('confirms the post on its page when every image was attached', async () => {
  fetchMock.mockImplementation(async () => uploaded());
  await submitWithImages(newPostForm, 2);

  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(router.push).toHaveBeenCalledExactlyOnceWith('/en/posts/post-1?toast=post_created');
  expect(showToast).not.toHaveBeenCalled();
});

it('keeps the attachment and shows the error when the post itself was refused', async () => {
  createForImages.mockResolvedValue({ error: 'rateLimited' });
  await submitWithImages(newPostForm);

  expect(screen.getByRole('alert').textContent).toBe('rateLimited');
  expect(screen.getByText('1 image attached.')).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});

describe('a post the server refused', () => {
  const spoilerForm = (
    <BasePostForm
      attachmentActions={attachmentActions}
      translationNamespace="topics.squares.newPostForm"
      enableSpoilerToggle
    />
  );
  const spoilerToggle = () => screen.getByRole<HTMLInputElement>('checkbox');

  // React resets a form when its action ends, whatever the action answered.
  it('leaves what was typed in the form, ready to be sent again', async () => {
    createPlain.mockResolvedValueOnce({ error: 'rateLimited' });
    render(spoilerForm);
    fireEvent.click(spoilerToggle());
    await submit('a long comment');

    expect(screen.getByRole('alert').textContent).toBe('rateLimited');
    expect(contentField().value).toBe('a long comment');
    expect(spoilerToggle().checked).toBe(true);
    expect(screen.getByText('14 / 2,000')).toBeTruthy();

    await act(async () => {
      fireEvent.click(submitButton());
    });
    const sent = createPlain.mock.calls[1][1] as FormData;
    expect(sent.get('content')).toBe('a long comment');
    expect(sent.get('isSpoiler')).toBe('on');
  });

  it('leaves the latest text when it is refused twice', async () => {
    createPlain.mockResolvedValue({ error: 'rateLimited' });
    render(spoilerForm);
    fireEvent.click(spoilerToggle());
    await submit('first');
    fireEvent.click(spoilerToggle());
    await submit('second');

    expect(contentField().value).toBe('second');
    expect(spoilerToggle().checked).toBe(false);
  });

  it('is cleared from the form once it is accepted', async () => {
    createPlain.mockResolvedValueOnce({ error: 'rateLimited' });
    render(spoilerForm);
    fireEvent.click(spoilerToggle());
    await submit('a long comment');
    await submit('a long comment');

    expect(contentField().value).toBe('');
    expect(spoilerToggle().checked).toBe(false);
  });

  it('leaves the text beside the images that were to go with it', async () => {
    createForImages.mockResolvedValue({ error: 'rateLimited' });
    await submitWithImages(newPostForm);

    expect(contentField().value).toBe('look at this');
  });
});
