/**
 * Support (支援する, `/support`)
 *
 * @description
 * Asks visitors to support the site, monthly or once, and starts the Stripe
 * Checkout for whichever they pick.
 *
 * ## Titles
 * The page title is the short section name ("Support"), and the section
 * title under it names the service by its brand name (`metadata.siteName`,
 * 心眼チェス / Shingan Chess), the name the header shows, as the other
 * content pages do. The document `<title>` keeps `support.title`, written
 * with the search-facing name, for search results.
 *
 * ## Support is optional and buys nothing
 * Every feature is free for everyone. Support unlocks no feature and lifts
 * no limit, and no permission check reads whether someone supports. That is
 * a product decision, not a gap to fill later: once paying gets you
 * something, the payment stops being support and becomes a purchase, and the
 * page would have to be written (and policed) as a sales page. A
 * lichess-style perk, such as a month of AI reviews for a one-time payment,
 * was considered and rejected for that reason.
 *
 * The one thing support does give is a thank-you a member may wear: a
 * supporter badge (サポーターバッジ) beside their display name, any shape in
 * any colour, chosen in the picker below the options. It changes how the
 * name looks and nothing the member can do. Anyone who has supported once,
 * monthly or one-time, may choose one, and keeps it after a subscription
 * ends (`profiles.supporter_since`).
 *
 * ## Both kinds take any amount
 * Monthly support is any whole number of dollars from $1 to $500: the page
 * offers $1, $5, $10 and $50 as one-press choices and a field for any other
 * amount, and Checkout bills it as a $1 recurring Price taken that many
 * times (`support-options.ts` has why: the quantity is what the supporter
 * changes in the Stripe customer portal, and Stripe's pay-what-you-want
 * Prices cannot recur). One-time support is a single pay-what-you-want
 * Price, so its amount is entered on Stripe's Checkout page and this page has
 * no field for it.
 *
 * Both kinds require signing in, so a guest pressing either button goes to
 * sign-in first and comes back here. A public form that takes small card
 * payments is a standard target for card testing; the Checkout Server Action
 * enforces the sign-in, the ban check and a per-user rate limit.
 *
 * @flow
 * - Intro: what the site costs and that support is voluntary
 * - Monthly: pick or type an amount ($5 by default) and start Checkout, or, for a
 *   current monthly supporter, a link to manage their support instead
 * - One-time: one button; the amount is chosen on Stripe's page
 * - Notes: payment processor and currency, how to change or stop, refunds
 * - Supporter badge: a member who has supported picks a shape and a colour
 *   for the badge beside their name, or takes it off
 * - After a one-time Checkout, Stripe returns here with `?status=thanks`
 */
import { Suspense } from 'react';

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/routing';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

import { SupportOptions } from './_components/SupportOptions';
import { SupportThanks } from './_components/SupportThanks';
import { SupporterBadgePicker } from './_components/SupporterBadgePicker';

// Safe to prerender: the tiers are code-defined and the copy is i18n-driven.
// The only per-user state — whether the visitor already supports monthly —
// is overlaid by the `SupportOptions` client component after hydration, and
// the `?status=thanks` banner is read on the client inside `<Suspense>` so
// that reading the query string does not opt the page out of prerendering.

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'support', path: 'support' });
}

export default async function SupportPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'support' });
  const tMetadata = await getTranslations({ locale, namespace: 'metadata' });
  const siteName = tMetadata('siteName');

  return (
    <PageLayout title={t('pageTitle')} locale={locale} breadcrumb={[{ label: t('pageTitle') }]}>
      <SectionTitle>{t('heading', { siteName })}</SectionTitle>
      <div className="mx-auto mt-6 max-w-2xl space-y-6">
        <Suspense fallback={null}>
          <SupportThanks />
        </Suspense>

        <div className="space-y-2 text-muted-foreground">
          <p>{t('intro1', { siteName })}</p>
          <p>{t('intro2')}</p>
          <p>{t('intro3')}</p>
        </div>

        <SupportOptions locale={locale} />

        <SupporterBadgePicker />

        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t('notes.payment')}</li>
          <li>{t('notes.monthlyChange')}</li>
          <li>
            {t.rich('notes.refund', {
              contact: (chunks) => (
                <Link
                  href="/contact"
                  locale={locale}
                  className="text-foreground underline hover:opacity-80 transition-colors"
                >
                  {chunks}
                </Link>
              ),
            })}
          </li>
        </ul>
      </div>
    </PageLayout>
  );
}
