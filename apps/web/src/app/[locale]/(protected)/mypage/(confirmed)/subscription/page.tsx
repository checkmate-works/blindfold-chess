/**
 * Monthly support (毎月の支援, `/mypage/subscription`)
 *
 * @description
 * Shows the signed-in user's monthly support (a Stripe subscription) and opens the customer portal to change the amount or stop it. The thank-you after checkout is a toast raised by the Checkout return route (`?toast=subscription_started`).
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { getAuthenticatedUser } from '@/lib/auth';
import { getUserSubscription } from '@/lib/billing/subscription';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocaleSearchPageProps as Props } from '@/app/[locale]/_lib/types';

import { SubscriptionStatus } from './_components/SubscriptionStatus';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'MypageSubscription',
    path: 'mypage/subscription',
    omitDescription: true,
  });
}

export default async function SubscriptionPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'MypageSubscription' });

  const user = await getAuthenticatedUser();
  const subscription = await getUserSubscription(user.id);

  return (
    <PageLayout
      title={t('title')}
      locale={locale}
      breadcrumb={[{ label: t('breadcrumbMypage'), href: '/mypage' }, { label: t('title') }]}
    >
      <SectionTitle>{t('sectionTitle')}</SectionTitle>
      <div className="space-y-6">
        <SubscriptionStatus subscription={subscription} locale={locale} />
      </div>
    </PageLayout>
  );
}
