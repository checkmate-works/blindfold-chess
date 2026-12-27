'use client';

import { useEffect, useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { captureError } from '@/lib/sentry/capture-error';
import { createClient } from '@/lib/supabase/client';

import { useToast } from '@/app/[locale]/_contexts/ToastContext';

type OAuthRequest = {
  provider: 'google' | 'apple';
  namespace: 'signIn' | 'signUp';
  /** Internal path to return to after auth, sent to `/auth/callback` as `next`. */
  next?: string;
  /** Further query parameters of the `/auth/callback` URL. */
  callbackParams?: Record<string, string>;
  /** Scopes to ask for on top of the provider's defaults. */
  scopes?: string;
};

/**
 * Starts Supabase's hosted OAuth redirect. `isLoading` turns true when it
 * starts and normally stays true, because the browser is leaving the page.
 *
 * It turns false again in the two cases where the reader is still, or once
 * more, looking at the button:
 *
 * - The redirect could not start. `signInWithOAuth` never resolves with an
 *   error for this flow: it builds the provider URL locally and navigates, so
 *   a failure (storage refused, no public env vars) is a throw or a `null`
 *   client.
 * - The reader pressed Back on the provider's page and the browser restored
 *   this one from its back/forward cache, state included. Without the reset
 *   the button would stay disabled until a reload. `/sign-in` itself is served
 *   `no-store`, which keeps it out of that cache in Chrome, but the header
 *   that counts is the one of the document the visit started on: after an
 *   in-app move from a static page the restore does happen.
 */
export function useOAuthSignIn({
  provider,
  namespace,
  next,
  callbackParams = {},
  scopes,
}: OAuthRequest) {
  const t = useTranslations(namespace);
  const { showToast } = useToast();
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsLoading(false);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  async function start() {
    setIsLoading(true);
    try {
      const supabase = createClient();
      if (!supabase) throw new Error('Supabase client is not configured');

      const callback = new URL('/auth/callback', window.location.origin);
      if (next) callback.searchParams.set('next', next);
      for (const [name, value] of Object.entries(callbackParams)) {
        callback.searchParams.set(name, value);
      }

      await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: callback.toString(), ...(scopes && { scopes }) },
      });
    } catch (error) {
      setIsLoading(false);
      showToast(t('authError'), 'error');
      captureError(error, `OAuth sign-in could not start (${provider})`);
    }
  }

  return { isLoading, start };
}
