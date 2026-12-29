import { act, renderHook, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useImageUpload } from './useImageUpload';

/**
 * Just enough of a Tiptap editor for the upload flow: the placeholder insert
 * chain and a document with no placeholder left to replace.
 */
function fakeEditor(): Editor {
  const chain = {
    focus: () => chain,
    setImage: () => chain,
    run: () => true,
  };
  return {
    chain: () => chain,
    state: { doc: { descendants: () => {} }, tr: { docChanged: false } },
    view: { dispatch: vi.fn() },
  } as unknown as Editor;
}

function pngFile(): File {
  return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'board.png', {
    type: 'image/png',
  });
}

describe('useImageUpload', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ publicUrl: 'https://example.test/i.png' }), { status: 201 })
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts to the admin image route when no endpoint is given', async () => {
    const { result } = renderHook(() =>
      useImageUpload({ editor: fakeEditor(), articleId: 'article-1' })
    );

    act(() => result.current.handleFiles([pngFile()]));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/articles/article-1/images');
  });

  it('posts to the endpoint built from the article ID when one is given', async () => {
    const { result } = renderHook(() =>
      useImageUpload({
        editor: fakeEditor(),
        articleId: 'article-1',
        uploadEndpoint: (id) => `/api/articles/${id}/images`,
      })
    );

    act(() => result.current.handleFiles([pngFile()]));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/articles/article-1/images');
  });

  it.each([
    [
      "the server's code",
      () => Response.json({ error: 'insert_failed' }, { status: 500 }),
      'insert_failed',
    ],
    [
      'upload_failed when the answer holds no code',
      () => new Response('<html>', { status: 502 }),
      'upload_failed',
    ],
    [
      'upload_failed when there was no answer',
      () => Promise.reject(new TypeError('Failed to fetch')),
      'upload_failed',
    ],
  ])('reports %s', async (_label, answer, code) => {
    fetchMock.mockImplementation(async () => answer());
    const onImageUploadError = vi.fn();
    const { result } = renderHook(() =>
      useImageUpload({ editor: fakeEditor(), articleId: 'article-1', onImageUploadError })
    );

    act(() => result.current.handleFiles([pngFile()]));

    await waitFor(() => expect(onImageUploadError).toHaveBeenCalledTimes(1));
    expect(onImageUploadError).toHaveBeenCalledWith(code);
  });

  it('reports file_too_large without uploading a file over the limit', () => {
    const onImageUploadError = vi.fn();
    const { result } = renderHook(() =>
      useImageUpload({ editor: fakeEditor(), articleId: 'article-1', onImageUploadError })
    );
    const file = pngFile();
    Object.defineProperty(file, 'size', { value: 5 * 1024 * 1024 + 1 });

    act(() => result.current.handleFiles([file]));

    expect(onImageUploadError).toHaveBeenCalledWith('file_too_large');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uploads nothing before the article has been saved', () => {
    const { result } = renderHook(() =>
      useImageUpload({ editor: fakeEditor(), uploadEndpoint: (id) => `/api/articles/${id}/images` })
    );

    expect(result.current.imageUploadEnabled).toBe(false);
    act(() => result.current.handleFiles([pngFile()]));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
