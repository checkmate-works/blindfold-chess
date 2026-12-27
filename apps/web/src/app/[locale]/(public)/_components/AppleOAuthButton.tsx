'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FaApple } from 'react-icons/fa';

import { SIGN_IN_PROVIDER_APPLE, SIGN_IN_PROVIDER_PARAM } from '@/lib/users/account-page-notice';

import { useOAuthSignIn } from './use-oauth-sign-in';

type Props = {
  namespace: 'signIn' | 'signUp';
  /** Internal path to return to after auth; see `GoogleOAuthButton`. */
  next?: string;
};

/**
 * Sign in with Apple, through Supabase's hosted OAuth redirect.
 *
 * Apple's Human Interface Guidelines ask for the Apple logo and Apple's own
 * wording on a solid black button (white on a dark background), at least as
 * prominent as any other sign-in button, so it is drawn in the inverted
 * foreground / background pair rather than as the Google button's outlined
 * card. The scope asks for the email only: the username is chosen on the
 * set-up page, so the name Apple would share is never used.
 *
 * The return leg is the same `/auth/callback` as Google's. That handler also
 * keeps the Apple refresh token Supabase hands back, which account deletion
 * needs to revoke the app's access at Apple (`@/lib/apple/refresh-tokens`).
 */
export function AppleOAuthButton({ namespace, next }: Props) {
  const t = useTranslations(namespace);
  const { isLoading, start } = useOAuthSignIn({
    provider: 'apple',
    namespace,
    next,
    callbackParams: { [SIGN_IN_PROVIDER_PARAM]: SIGN_IN_PROVIDER_APPLE },
    scopes: 'email',
  });

  return (
    <button
      onClick={start}
      disabled={isLoading}
      className="flex items-center justify-center gap-3 w-full max-w-sm mx-auto px-6 py-3 bg-foreground text-background rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <FaApple className="w-5 h-5" aria-hidden="true" />
      <span className="text-sm font-medium">
        {isLoading ? t('appleOAuthLoading') : t('appleOAuth')}
      </span>
    </button>
  );
}
