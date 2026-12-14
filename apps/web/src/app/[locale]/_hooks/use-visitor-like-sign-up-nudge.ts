'use client';

import { useCallback } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { useToast } from '../_contexts/ToastContext';
import { useCurrentPathAsNext } from './use-current-path-as-next';

/** Set once the nudge has been shown in this browser; never cleared. */
export const LIKE_SIGN_UP_NUDGE_STORAGE_KEY = 'blindfold-chess-like-sign-up-nudge-shown';

/**
 * Whether the nudge may be shown now. Unreadable storage (private mode,
 * tracking protection, a sandboxed iframe) counts as "already shown": without
 * a place to remember it, the toast would reappear on every like, which is
 * the nagging this once-per-browser limit exists to prevent.
 */
function claimNudge(): boolean {
  try {
    const storage = window.localStorage;
    if (storage.getItem(LIKE_SIGN_UP_NUDGE_STORAGE_KEY) !== null) return false;
    storage.setItem(LIKE_SIGN_UP_NUDGE_STORAGE_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns a callback that, the first time a signed-out visitor's like
 * succeeds in this browser, shows a tappable toast inviting them to sign up
 * (the toast links to sign-up and brings them back to this page).
 *
 * @design The invitation comes after the like, not instead of it. Visitors
 *   can like without an account (the server remembers them by a cookie), so
 *   blocking the heart with a sign-up modal would undo that; but a visitor's
 *   likes live only in that browser's cookie and are not carried over to an
 *   account, so the toast tells them what signing up keeps. A toast rather
 *   than a modal so reading is not interrupted.
 *
 * @design Once per browser, remembered in localStorage rather than in the
 *   visitor cookie: the cookie is httpOnly and set only by the like Server
 *   Action, and writing it again would re-render the whole page. Clearing site
 *   data shows the nudge again, which is acceptable for a one-line hint.
 */
export function useVisitorLikeSignUpNudge(): () => void {
  const t = useTranslations('authPrompt');
  const { showToast } = useToast();
  const next = useCurrentPathAsNext();

  return useCallback(() => {
    if (!claimNudge()) return;
    showToast(t('likeSignUpNudge'), 'info', {
      href: `/sign-up?next=${encodeURIComponent(next)}`,
    });
  }, [next, showToast, t]);
}
