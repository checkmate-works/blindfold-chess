'use client';

import { useSearchParams } from 'next/navigation';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

/**
 * Thank-you banner shown when Stripe returns a one-time supporter to
 * `/support?status=thanks`.
 *
 * Reading the query string on the server would make the whole page dynamic,
 * so this reads it on the client instead. `useSearchParams` must sit under a
 * `<Suspense>` boundary (the page provides one); without it the entire page
 * falls back to client-side rendering at build time.
 */
export function SupportThanks() {
  const t = useTranslations('support');
  const searchParams = useSearchParams();

  if (searchParams.get('status') !== 'thanks') return null;

  return (
    <div
      role="status"
      className="rounded-lg bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 p-4"
    >
      <p className="text-sm text-green-800 dark:text-green-200">{t('thanks')}</p>
    </div>
  );
}
