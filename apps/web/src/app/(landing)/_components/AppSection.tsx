import type { getTranslations } from 'next-intl/server';

import { FaMobileAlt } from 'react-icons/fa';

import { AppDownloadPanel } from '@/app/[locale]/_components/app-download/AppDownloadPanel';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = {
  locale: Locale;
  t: Awaited<ReturnType<typeof getTranslations<'landing'>>>;
};

/**
 * The landing page's "iPhone app" section.
 *
 * Built to the same heading shape as its sibling sections, but with the App
 * Store badge and a QR code where they put a call-to-action button: the
 * secondary button is this page's mark for "start here, inside the app", and
 * a link that leaves for the App Store should not borrow it.
 *
 * It sits last, right above the footer, so a visitor reads what the web app
 * does before being offered a second place to do it.
 *
 * Not re-exported from `_components/index.ts`: it pulls in a Server Component
 * that value-imports `next-intl/server`, which would break any Client
 * Component importing that barrel.
 */
export function AppSection({ locale, t }: Props) {
  return (
    <section id="app" className="py-24 px-6 bg-background border-t border-border/50">
      <div className="max-w-4xl mx-auto flex flex-col items-center text-center space-y-8">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center text-primary text-3xl">
          <FaMobileAlt />
        </div>
        <div className="space-y-2">
          <h2 className="text-3xl font-bold">{t('app.title')}</h2>
        </div>
        <p className="text-lg leading-relaxed text-muted-foreground max-w-2xl">
          {t('app.description')}
        </p>
        <div className="pt-4">
          <AppDownloadPanel locale={locale} size="lg" align="center" />
        </div>
      </div>
    </section>
  );
}
