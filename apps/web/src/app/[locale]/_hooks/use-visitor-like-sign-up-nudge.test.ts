// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LIKE_SIGN_UP_NUDGE_STORAGE_KEY,
  useVisitorLikeSignUpNudge,
} from './use-visitor-like-sign-up-nudge';

vi.mock('@/i18n/use-safe-translations');

const mockShowToast = vi.fn();

vi.mock('../_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('./use-current-path-as-next', () => ({
  useCurrentPathAsNext: () => '/ja/topics/abc?tab=new',
}));

describe('useVisitorLikeSignUpNudge', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockShowToast.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a tappable toast linking to sign-up and back to this page', () => {
    const { result } = renderHook(() => useVisitorLikeSignUpNudge());

    act(() => {
      result.current();
    });

    expect(mockShowToast).toHaveBeenCalledTimes(1);
    const [message, type, options] = mockShowToast.mock.calls[0];
    expect(message).toContain('likeSignUpNudge');
    expect(type).toBe('info');
    expect(options).toEqual({
      href: `/sign-up?next=${encodeURIComponent('/ja/topics/abc?tab=new')}`,
    });
  });

  it('shows the toast only once per browser', () => {
    const { result } = renderHook(() => useVisitorLikeSignUpNudge());

    act(() => {
      result.current();
      result.current();
    });

    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(LIKE_SIGN_UP_NUDGE_STORAGE_KEY)).not.toBeNull();
  });

  it('does not show the toast when this browser has already seen it', () => {
    window.localStorage.setItem(LIKE_SIGN_UP_NUDGE_STORAGE_KEY, '1');
    const { result } = renderHook(() => useVisitorLikeSignUpNudge());

    act(() => {
      result.current();
    });

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('does not show the toast when storage is unavailable, so it cannot repeat on every like', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const { result } = renderHook(() => useVisitorLikeSignUpNudge());

    act(() => {
      result.current();
    });

    expect(mockShowToast).not.toHaveBeenCalled();
  });
});
