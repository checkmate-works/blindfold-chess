'use client';

import { useId, useState } from 'react';

import { usePathname } from 'next/navigation';

import { Button } from '@/app/_components';
import { isSupportedLocale } from '@/i18n/supported-locale';
import { useSafeLocale } from '@/i18n/use-safe-locale';
import { useSafeTranslations } from '@/i18n/use-safe-translations';

import { CURRENT_TERMS_VERSION, TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';

import { acceptTerms } from '../_actions/acceptTerms';
import { useAuth } from '../_contexts/AuthContext';
import { TEXT_LINK_CLASSES } from '../_lib/link-classes';
import { Modal } from './Modal';

/**
 * Paths (without the locale prefix) where the prompt never shows; each also
 * covers everything below it.
 *
 * A member who has not accepted must still be able to read what they are
 * asked to accept (`/terms`, `/privacy`), ask about it (`/contact`), leave
 * without accepting (`/mypage/delete-account`), and see why their account is
 * suspended (`/banned`). Reporting (`/report`) and blocking
 * (`/u/<username>/block`, matched by {@link isBlockConfirmationPath}) are how
 * a member protects themselves from others, so they work to the end without
 * accepting first. None of these pages publishes anything, and if one could,
 * the server-side terms check on that write would still refuse it.
 */
const EXEMPT_PATHS = [
  '/terms',
  '/privacy',
  '/contact',
  '/mypage/delete-account',
  '/banned',
  '/report',
] as const;

/** `/u/<username>/block`, the block confirmation page. */
function isBlockConfirmationPath(path: string): boolean {
  return /^\/u\/[^/]+\/block(?:\/|$)/.test(path);
}

function pathWithoutLocale(pathname: string): string {
  const [, first = '', ...rest] = pathname.split('/');
  if (!isSupportedLocale(first)) return pathname;
  return `/${rest.join('/')}`;
}

/** Whether the prompt stays hidden on `pathname` (with or without a locale prefix). */
export function isTermsConsentExemptPath(pathname: string): boolean {
  const path = pathWithoutLocale(pathname);
  if (isBlockConfirmationPath(path)) return true;
  return EXEMPT_PATHS.some((exempt) => path === exempt || path.startsWith(`${exempt}/`));
}

/**
 * The consent prompt: a dialog that cannot be dismissed, shown on page load
 * to a signed-in, registered member who has not accepted the current terms
 * version (`useAuth().termsAcceptanceRequired`). The member either agrees —
 * recording the version this bundle shows, {@link CURRENT_TERMS_VERSION} — or
 * signs out.
 *
 * @design Guidance, not the guarantee
 * The prompt is skipped whenever the session read fails (the flag is then
 * `false`), and a determined client can remove it. What actually stops a
 * member who has not accepted from publishing is the server-side check on
 * every write path that creates or changes content others see. The prompt
 * exists so a member meets the terms before running into that refusal.
 *
 * @design No way to close it
 * No close button (the `Modal` header with its close button is only rendered
 * for a `title`, so the heading is rendered here instead), `onClose` does
 * nothing (so Escape and a click on the backdrop do not close it), and focus
 * is trapped inside. A member who does not want to accept signs out, or
 * leaves through one of the exempt pages (account deletion among them).
 *
 * @design Exempt pages
 * See {@link EXEMPT_PATHS}: reading the terms and privacy policy, contacting
 * us, deleting the account, the suspension notice, and reporting and blocking
 * all stay reachable without accepting.
 *
 * Decided from `useAuth` and `usePathname` only: it is mounted in the root
 * providers of every localized page, and reading cookies or headers on the
 * server there would turn the static pages dynamic.
 */
export function TermsConsentPrompt() {
  const { user, isLoading, termsAcceptanceRequired } = useAuth();
  const pathname = usePathname();

  if (isLoading || !user || !termsAcceptanceRequired) return null;
  if (isTermsConsentExemptPath(pathname ?? '')) return null;
  return <TermsConsentDialog />;
}

function TermsConsentDialog() {
  const t = useSafeTranslations('Common');
  const locale = useSafeLocale();
  const { refreshUser, signOut } = useAuth();
  const titleId = useId();
  const bodyId = useId();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAgree = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      const result = await acceptTerms(CURRENT_TERMS_VERSION);
      if ('error' in result) {
        setError(
          result.error === TERMS_VERSION_MISMATCH_ERROR
            ? t('termsConsent.outdated')
            : t('termsConsent.error')
        );
        setIsSubmitting(false);
        return;
      }
      // The prompt unmounts once the refreshed session no longer asks for
      // consent.
      await refreshUser();
    } catch {
      setError(t('termsConsent.error'));
    }
    setIsSubmitting(false);
  };

  return (
    <Modal
      isOpen
      onClose={() => {}}
      trapFocus
      maxWidth="max-w-lg"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
    >
      <h2 id={titleId} className="text-xl font-semibold text-foreground">
        {t('termsConsent.title')}
      </h2>
      <p id={bodyId} className="mt-3 text-sm text-foreground">
        {t('termsConsent.body')}
      </p>
      <p className="mt-3 text-sm">
        <a
          href={`/${locale}/terms`}
          target="_blank"
          rel="noopener noreferrer"
          className={TEXT_LINK_CLASSES}
        >
          {t('termsConsent.termsLink')}
        </a>
      </p>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => void signOut()}
          disabled={isSubmitting}
        >
          {t('termsConsent.signOut')}
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={() => void handleAgree()}
          disabled={isSubmitting}
        >
          {isSubmitting ? t('termsConsent.agreeing') : t('termsConsent.agree')}
        </Button>
      </div>
    </Modal>
  );
}
