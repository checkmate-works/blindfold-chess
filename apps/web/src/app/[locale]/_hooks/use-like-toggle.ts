'use client';

import { useCallback, useState, useTransition } from 'react';

import type { ToggleLikeResult } from '@/lib/db/like-actions';

import { useAuth } from '../_contexts/AuthContext';
import { needsAuthPrompt } from '../_lib/auth-prompt-errors';
import { useVisitorLikeSignUpNudge } from './use-visitor-like-sign-up-nudge';

export type { ToggleLikeResult };

type Options = {
  initialLikeCount: number;
  initialLikedByMe: boolean;
  /** Bound like Server Action; the caller decides which endpoint this hits. */
  onToggle: () => Promise<ToggleLikeResult>;
};

/**
 * Optimistic-update state machine shared by every like surface (heart icon,
 * full-width CTA, ...). Extracted out of `LikeToggleButton` so bespoke like
 * UIs can reuse the same rollback/prompt behavior instead of re-deriving it.
 *
 * Visitors who are not signed in can like too: the Server Action identifies
 * them by an httpOnly cookie it issues on their first like, so this hook calls
 * the action for them exactly as it does for members. The `AuthPromptModal`
 * opens only in two cases:
 * - a provisional member (signed in, no profile / username yet) taps the
 *   heart: they are asked to finish registration before, not after, the like.
 *   A signed-in viewer always likes as their member account and never through
 *   the visitor cookie, so who liked stays explainable for notifications,
 *   blocks and the activity log; a provisional account cannot like yet;
 * - the server answers `signInRequired` / `profileRequired`
 *   ({@link needsAuthPrompt}); the optimistic update is rolled back first. A
 *   visitor gets that answer when the auth server is down (the server then
 *   refuses to fall back to the visitor cookie, because it cannot know whether
 *   the viewer is a member) and for a members-only announcement, which
 *   visitors cannot read and therefore cannot like.
 *
 * Every other error (rate limit, ban, a deleted post, ...) and a network
 * failure roll back silently, for visitors and members alike.
 *
 * When a signed-out visitor's like succeeds, the first one in this browser
 * also shows a sign-up toast ({@link useVisitorLikeSignUpNudge}); the like
 * itself is never held back for it.
 */
export function useLikeToggle({ initialLikeCount, initialLikedByMe, onToggle }: Options) {
  const [isPending, startTransition] = useTransition();
  const { user, isProvisional } = useAuth();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const nudgeSignUp = useVisitorLikeSignUpNudge();

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
  }, []);

  // Confirmed state: latest value returned by the server, or initial value
  const [confirmed, setConfirmed] = useState({
    liked: initialLikedByMe,
    count: initialLikeCount,
  });

  // Temporary state used only during optimistic updates
  const [optimistic, setOptimistic] = useState<{
    liked: boolean;
    count: number;
  } | null>(null);

  // Display value: use optimistic value during updates, otherwise confirmed value
  const display = optimistic ?? confirmed;

  const toggle = () => {
    if (user && isProvisional) {
      setIsModalOpen(true);
      return;
    }

    startTransition(async () => {
      // Optimistic update: reflect in UI immediately
      const newLiked = !display.liked;
      const newCount = display.count + (newLiked ? 1 : -1);
      setOptimistic({ liked: newLiked, count: newCount });

      try {
        const result = await onToggle();

        if ('error' in result) {
          // On error: rollback optimistic update
          setOptimistic(null);
          if (needsAuthPrompt(result.error)) {
            setIsModalOpen(true);
          }
          return;
        }

        // On success: update state with server-confirmed values
        setConfirmed({ liked: result.liked, count: result.likeCount });
        if (!user && result.liked) nudgeSignUp();
      } catch {
        // Network error etc.: rollback
      } finally {
        setOptimistic(null);
      }
    });
  };

  return {
    liked: display.liked,
    count: display.count,
    isPending,
    toggle,
    isModalOpen,
    closeModal,
  };
}
