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
    <div role="status" className="rounded-lg border border-success/30 bg-success-soft p-4">
      <p className="text-sm text-success-soft-foreground">{t('thanks')}</p>
    </div>
  );
}
