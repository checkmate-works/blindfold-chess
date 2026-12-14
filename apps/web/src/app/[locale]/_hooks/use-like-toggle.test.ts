// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useLikeToggle } from './use-like-toggle';

const MEMBER = { user: { id: 'user-1', email: 'test@example.com' }, isProvisional: false };
const VISITOR = { user: null, isProvisional: false };
const PROVISIONAL = { user: { id: 'user-2', email: 'new@example.com' }, isProvisional: true };

const mockUseAuth = vi.fn();

vi.mock('../_contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

const mockNudgeSignUp = vi.fn();

vi.mock('./use-visitor-like-sign-up-nudge', () => ({
  useVisitorLikeSignUpNudge: () => mockNudgeSignUp,
}));

describe('useLikeToggle', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue(MEMBER);
    mockNudgeSignUp.mockReset();
  });

  it('does not show the sign-up nudge when a member likes', async () => {
    const onToggle = vi.fn().mockResolvedValue({ liked: true, likeCount: 4 });
    const { result } = renderHook(() =>
      useLikeToggle({ initialLikeCount: 3, initialLikedByMe: false, onToggle })
    );

    act(() => {
      result.current.toggle();
    });

    await waitFor(() => expect(result.current.liked).toBe(true));
    expect(mockNudgeSignUp).not.toHaveBeenCalled();
  });

  it('starts from the initial like state', () => {
    const { result } = renderHook(() =>
      useLikeToggle({ initialLikeCount: 3, initialLikedByMe: false, onToggle: vi.fn() })
    );

    expect(result.current.liked).toBe(false);
    expect(result.current.count).toBe(3);
  });

  it('reconciles with the server-confirmed liked/count after a successful toggle', async () => {
    const onToggle = vi.fn().mockResolvedValue({ liked: true, likeCount: 4 });
    const { result } = renderHook(() =>
      useLikeToggle({ initialLikeCount: 3, initialLikedByMe: false, onToggle })
    );

    act(() => {
      result.current.toggle();
    });

    await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.liked).toBe(true));
    expect(result.current.count).toBe(4);
    expect(result.current.isModalOpen).toBe(false);
  });

  it('rolls back silently when the server reports an error other than a sign-in request', async () => {
    const onToggle = vi.fn().mockResolvedValue({ error: 'rateLimited' });
    const { result } = renderHook(() =>
      useLikeToggle({ initialLikeCount: 3, initialLikedByMe: false, onToggle })
    );

    act(() => {
      result.current.toggle();
    });

    await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.liked).toBe(false));
    expect(result.current.count).toBe(3);
    expect(result.current.isModalOpen).toBe(false);
  });

  it('rolls back to the initial state on a rejected promise (network error)', async () => {
    const onToggle = vi.fn().mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() =>
      useLikeToggle({ initialLikeCount: 3, initialLikedByMe: false, onToggle })
    );

    act(() => {
      result.current.toggle();
    });

    await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.liked).toBe(false));
    expect(result.current.count).toBe(3);
    expect(result.current.isModalOpen).toBe(false);
  });

  describe('a visitor who is not signed in', () => {
    beforeEach(() => {
      mockUseAuth.mockReturnValue(VISITOR);
    });

    it('calls the action and applies the result without opening the sign-in prompt', async () => {
      const onToggle = vi.fn().mockResolvedValue({ liked: true, likeCount: 1 });
      const { result } = renderHook(() =>
        useLikeToggle({ initialLikeCount: 0, initialLikedByMe: false, onToggle })
      );

      act(() => {
        result.current.toggle();
      });

      await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(result.current.liked).toBe(true));
      expect(result.current.count).toBe(1);
      expect(result.current.isModalOpen).toBe(false);
    });

    it('shows the sign-up nudge after a successful like', async () => {
      const onToggle = vi.fn().mockResolvedValue({ liked: true, likeCount: 1 });
      const { result } = renderHook(() =>
        useLikeToggle({ initialLikeCount: 0, initialLikedByMe: false, onToggle })
      );

      act(() => {
        result.current.toggle();
      });

      await waitFor(() => expect(result.current.liked).toBe(true));
      expect(mockNudgeSignUp).toHaveBeenCalledTimes(1);
    });

    it('does not show the sign-up nudge when the visitor removes a like', async () => {
      const onToggle = vi.fn().mockResolvedValue({ liked: false, likeCount: 0 });
      const { result } = renderHook(() =>
        useLikeToggle({ initialLikeCount: 1, initialLikedByMe: true, onToggle })
      );

      act(() => {
        result.current.toggle();
      });

      await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(result.current.liked).toBe(false));
      expect(mockNudgeSignUp).not.toHaveBeenCalled();
    });

    it('does not show the sign-up nudge when the like fails', async () => {
      const onToggle = vi.fn().mockResolvedValue({ error: 'rateLimited' });
      const { result } = renderHook(() =>
        useLikeToggle({ initialLikeCount: 0, initialLikedByMe: false, onToggle })
      );

      act(() => {
        result.current.toggle();
      });

      await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(result.current.isPending).toBe(false));
      expect(mockNudgeSignUp).not.toHaveBeenCalled();
    });

    it('rolls back silently when rate limited, like a member', async () => {
      const onToggle = vi.fn().mockResolvedValue({ error: 'rateLimited' });
      const { result } = renderHook(() =>
        useLikeToggle({ initialLikeCount: 2, initialLikedByMe: false, onToggle })
      );

      act(() => {
        result.current.toggle();
      });

      await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(result.current.liked).toBe(false));
      expect(result.current.count).toBe(2);
      expect(result.current.isModalOpen).toBe(false);
    });

    it('rolls back and opens the sign-in prompt when the server answers signInRequired', async () => {
      const onToggle = vi.fn().mockResolvedValue({ error: 'signInRequired' });
      const { result } = renderHook(() =>
        useLikeToggle({ initialLikeCount: 2, initialLikedByMe: false, onToggle })
      );

      act(() => {
        result.current.toggle();
      });

      await waitFor(() => expect(result.current.isModalOpen).toBe(true));
      expect(onToggle).toHaveBeenCalledTimes(1);
      expect(result.current.liked).toBe(false);
      expect(result.current.count).toBe(2);

      act(() => {
        result.current.closeModal();
      });
      expect(result.current.isModalOpen).toBe(false);
    });
  });

  it('opens the prompt without calling the action for a provisional member', () => {
    mockUseAuth.mockReturnValue(PROVISIONAL);
    const onToggle = vi.fn();
    const { result } = renderHook(() =>
      useLikeToggle({ initialLikeCount: 3, initialLikedByMe: false, onToggle })
    );

    act(() => {
      result.current.toggle();
    });

    expect(onToggle).not.toHaveBeenCalled();
    expect(result.current.isModalOpen).toBe(true);
    expect(result.current.liked).toBe(false);
    expect(result.current.count).toBe(3);
  });

  it('rolls back and opens the prompt when the server answers profileRequired to a member', async () => {
    const onToggle = vi.fn().mockResolvedValue({ error: 'profileRequired' });
    const { result } = renderHook(() =>
      useLikeToggle({ initialLikeCount: 3, initialLikedByMe: true, onToggle })
    );

    act(() => {
      result.current.toggle();
    });

    await waitFor(() => expect(result.current.isModalOpen).toBe(true));
    expect(result.current.liked).toBe(true);
    expect(result.current.count).toBe(3);
  });
});
