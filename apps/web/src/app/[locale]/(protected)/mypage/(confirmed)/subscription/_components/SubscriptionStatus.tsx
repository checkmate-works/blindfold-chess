'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import {
  isCancellationScheduled,
  isSubscriptionActive,
} from '@/lib/billing/subscription-constants';
import { formatSupportAmount } from '@/lib/billing/support-options';
import type { Subscription } from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

import { createPortalSession } from '../_actions/createPortalSession';

type Props = {
  subscription: Subscription | null;
  locale: string;
};

export function SubscriptionStatus({ subscription, locale }: Props) {
  const t = useTranslations('MypageSubscription');

  async function handleManage() {
    const result = await createPortalSession(locale);
    if (result && 'error' in result) {
      captureError(new Error(`Portal session error: ${result.error}`), 'Portal error');
    }
    // If successful, redirect happens via Server Action
  }

  if (!subscription) {
    return (
      <div className="rounded-xl border border-border bg-card p-6">
        <h3 className="font-semibold">{t('noSubscription')}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{t('noSubscriptionDescription')}</p>
        <a
          href={`/${locale}/support`}
          className="mt-4 inline-block rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          {t('viewSupportOptions')}
        </a>
      </div>
    );
  }

  const isActive = isSubscriptionActive(subscription);
  const isCanceling = isCancellationScheduled(subscription);

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{t('supporterPlan')}</h3>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            isActive
              ? isCanceling
                ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-200'
                : 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200'
              : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200'
          }`}
        >
          {isCanceling ? t('statusCanceling') : isActive ? t('statusActive') : t('statusInactive')}
        </span>
      </div>

      <dl className="mt-4 space-y-2 text-sm">
        {subscription.amountMinor !== null && subscription.currency !== null && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t('monthlyAmount')}</dt>
            <dd className="font-medium">
              {t('amountPerMonth', {
                amount: formatSupportAmount(subscription.amountMinor, subscription.currency),
              })}
            </dd>
          </div>
        )}
        {isCanceling && (
          <div>
            <dt className="text-muted-foreground">{t('cancelingNote')}</dt>
            <dd className="font-medium text-yellow-700 dark:text-yellow-300">
              {t('endsOn', {
                date: new Date(subscription.currentPeriodEnd).toLocaleDateString(locale),
              })}
            </dd>
          </div>
        )}
        {!isCanceling && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t('nextBilling')}</dt>
            <dd>{new Date(subscription.currentPeriodEnd).toLocaleDateString(locale)}</dd>
          </div>
        )}
      </dl>

      <button
        onClick={handleManage}
        className="mt-6 w-full rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
      >
        {t('manageSupport')}
      </button>
    </div>
  );
}
