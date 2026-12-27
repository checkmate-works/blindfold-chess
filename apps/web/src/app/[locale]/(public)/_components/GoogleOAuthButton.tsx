'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FcGoogle } from 'react-icons/fc';

import { useOAuthSignIn } from './use-oauth-sign-in';

type Props = {
  namespace: 'signIn' | 'signUp';
  /**
   * Internal path to return to after auth (validated upstream by `resolveReturnPath`).
   * Forwarded to `/auth/callback` so a CTA-gated page can round-trip the user
   * back. Omitted → the callback falls back to its default (mypage).
   */
  next?: string;
};

export function GoogleOAuthButton({ namespace, next }: Props) {
  const t = useTranslations(namespace);
  // Google's consent screen shows a "name and profile picture" permission, but
  // this app does not use that data: Supabase Auth (GoTrue) hardcodes `email`
  // and `profile` as the Google provider's default scopes, and the client-side
  // `scopes` parameter only adds to them.
  // https://github.com/supabase/auth/blob/master/internal/api/provider/google.go
  const { isLoading, start } = useOAuthSignIn({ provider: 'google', namespace, next });

  return (
    <button
      onClick={start}
      disabled={isLoading}
      className="flex items-center justify-center gap-3 w-full max-w-sm mx-auto px-6 py-3 bg-card border border-border rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <FcGoogle className="w-5 h-5" />
      <span className="text-sm font-medium text-foreground">
        {isLoading ? t('googleOAuthLoading') : t('googleOAuth')}
      </span>
    </button>
  );
}
