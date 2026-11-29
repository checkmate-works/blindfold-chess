import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useCreativeImageUpload } from './use-creative-image-upload';

/**
 * The upload widgets call `upload` / `remove` from `onChange` / `onClick` and
 * drop the returned promise, so a rejection escaping these functions is an
 * unhandled rejection the admin never sees: no error banner, nothing to
 * retry from. A request that never reaches the server (offline, connection
 * reset) is the case that rejects rather than returning a non-OK response.
 */
describe('useCreativeImageUpload', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const failNetwork = () =>
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

  it('reports a network failure during upload through onError instead of rejecting', async () => {
    failNetwork();
    const onError = vi.fn();
    const { result } = renderHook(() => useCreativeImageUpload('creative-1', onError));

    let path: string | null | undefined;
    await act(async () => {
      path = await result.current.upload('avatar', new File(['x'], 'a.png'), 'alt');
    });

    expect(path).toBeNull();
    expect(onError).toHaveBeenLastCalledWith('upload_failed');
    expect(result.current.isBusy('avatar')).toBe(false);
  });

  it('reports a network failure during removal through onError instead of rejecting', async () => {
    failNetwork();
    const onError = vi.fn();
    const { result } = renderHook(() => useCreativeImageUpload('creative-1', onError));

    let removed: boolean | undefined;
    await act(async () => {
      removed = await result.current.remove('thumbnail');
    });

    expect(removed).toBe(false);
    expect(onError).toHaveBeenLastCalledWith('delete_failed');
    expect(result.current.isBusy('thumbnail')).toBe(false);
  });
});
