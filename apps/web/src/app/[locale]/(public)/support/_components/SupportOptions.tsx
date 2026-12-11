'use client';

import { useEffect, useId, useState } from 'react';

import Link from 'next/link';
import { unstable_rethrow, useRouter } from 'next/navigation';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { withReturnPath } from '@/lib/auth-return-path';
import type { SupportChoice } from '@/lib/billing/support-options';
import {
  MAX_MONTHLY_SUPPORT_USD,
  MIN_MONTHLY_SUPPORT_USD,
  MONTHLY_SUPPORT_PRESETS,
  isMonthlySupportAmount,
} from '@/lib/billing/support-options';
import { captureError } from '@/lib/sentry/capture-error';

import { createSupportCheckout } from '@/app/[locale]/(protected)/mypage/(confirmed)/subscription/_actions/createSupportCheckout';
import { useAuth } from '@/app/[locale]/_contexts/AuthContext';
import type { Locale } from '@/app/[locale]/_lib/types';

import { getCurrentUserSupportStatus } from '../_actions/getCurrentUserSupportStatus';

type Props = {
  locale: Locale;
};

/** Preselected so that one press starts the most common monthly amount. */
const DEFAULT_MONTHLY_AMOUNT_USD = 5;

/**
 * The monthly amount the visitor's input names, or null when it names none
 * the action would accept. Only plain digits count: `Number()` alone would
 * also read `1e2`, ` 5 ` or `0x10` as numbers.
 */
function parseMonthlyAmount(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const amount = Number(text);
  return isMonthlySupportAmount(amount) ? amount : null;
}

/**
 * Amounts are whole US dollars and every locale shows them as `$5`: Stripe
 * charges in USD whatever the visitor's language, and a locale currency
 * format (`5 US$`, `US$ 5`) would make the same Price look different per
 * language.
 */
function formatUsd(amount: number): string {
  return `$${amount}`;
}

/**
 * Why the last Checkout attempt did not start, and from which card. Only two
 * wordings: a rate limit is something the visitor can wait out, everything
 * else is "try again shortly".
 */
type CheckoutFailure = {
  kind: SupportChoice['kind'];
  reason: 'rateLimited' | 'generic';
};

const PRIMARY_BUTTON_CLASS =
  'w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-60';

/**
 * Monthly and one-time support controls for the support page.
 *
 * Lives in a client component so the support page can stay free of
 * cookie-reading server APIs and be prerendered. The prerendered HTML shows
 * the anonymous view (the tier picker); after hydration a Server Action
 * reports whether the signed-in user already supports monthly, and if so the
 * picker is replaced by a link to manage that support. One-time support is
 * offered either way: paying once is never a duplicate of a subscription.
 *
 * The monthly amount is any whole number of dollars in the allowed range
 * (`support-options.ts` explains why it is a quantity of a $1 Price). The
 * common amounts are a native radio group, so arrow keys move between them
 * and screen readers announce it as one choice; the radios are visually
 * hidden and their labels carry the visible style and focus ring. Below it,
 * a text field takes any other amount. Both edit the same value: pressing a
 * preset writes it into the field, and typing a preset's amount checks that
 * preset. The field is `inputMode="numeric"` text rather than
 * `type="number"`, which would accept decimals and exponents and change the
 * value on a scroll over it. While the field names no allowed amount the
 * start button is disabled, and the range hint under the field turns into
 * an error.
 *
 * ## When Checkout does not start
 * A failed start shows one `role="alert"` line under the button that was
 * pressed, in that card only: at a payment entry point, a press that changes
 * nothing leaves the visitor unable to tell whether the press registered or
 * the payment failed. There are two wordings -- the per-user rate limit, and
 * everything else -- and the line clears when either button is pressed again.
 * A rate limit is not reported to Sentry: it is the visitor's own pace
 * tripping a limit that works as intended, not an outage to be alerted on.
 * Other failures still are.
 */
export function SupportOptions({ locale }: Props) {
  const t = useTranslations('support');
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [isMonthlySupporter, setIsMonthlySupporter] = useState(false);
  const [monthlyAmountText, setMonthlyAmountText] = useState(String(DEFAULT_MONTHLY_AMOUNT_USD));
  const [isStarting, setIsStarting] = useState(false);
  const [failure, setFailure] = useState<CheckoutFailure | null>(null);
  const monthlyHeadingId = useId();
  const monthlyAmountInputId = useId();
  const monthlyAmountHintId = useId();
  const monthlyAmount = parseMonthlyAmount(monthlyAmountText);
  const showsAmountError = monthlyAmountText !== '' && monthlyAmount === null;
  const oneTimeHeadingId = useId();

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setIsMonthlySupporter(false);
      return;
    }
    let cancelled = false;
    getCurrentUserSupportStatus()
      .then(({ isMonthlySupporter }) => {
        if (!cancelled) setIsMonthlySupporter(isMonthlySupporter);
      })
      .catch(() => {
        // The overlay is non-load-bearing: on failure the tier picker stays,
        // and Checkout itself refuses a second monthly subscription.
      });
    return () => {
      cancelled = true;
    };
  }, [user, authLoading]);

  async function startCheckout(choice: SupportChoice) {
    // `?next=` brings a guest back here after signing in, so the choice they
    // were about to make is one press away rather than lost on mypage.
    const signInUrl = withReturnPath(`/${locale}/sign-in`, `/${locale}/support`);
    if (!user) {
      router.push(signInUrl);
      return;
    }
    setFailure(null);
    setIsStarting(true);
    let result: Awaited<ReturnType<typeof createSupportCheckout>> | undefined;
    try {
      result = await createSupportCheckout(locale, choice);
    } catch (error) {
      // The successful path rejects too: the router signals the action's
      // redirect to Stripe by rejecting the call with Next's redirect error.
      // Rethrow that untouched (it is navigation, not a failure, and the
      // buttons should stay disabled while the browser leaves).
      unstable_rethrow(error);
      // Anything else (a network failure) re-enables the buttons so the
      // visitor can try again instead of facing a page that never responds.
      setIsStarting(false);
      setFailure({ kind: choice.kind, reason: 'generic' });
      captureError(error, 'Checkout error');
      return;
    }
    if (!result || !('error' in result)) {
      // No error code: the action redirected (handled above), so leave the
      // buttons disabled.
      return;
    }
    setIsStarting(false);
    switch (result.error) {
      case 'signInRequired':
        // The session lapsed between render and click; same destination the
        // guest branch above uses, so signing in resumes here.
        router.push(signInUrl);
        return;
      case 'banned':
        // Mirrors the `(protected)` layout, which sends a banned user to the
        // same page instead of rendering mypage.
        router.push(`/${locale}/banned`);
        return;
      case 'alreadySubscribed':
        // This tab rendered before the subscription existed (or the status
        // overlay had not caught up), so the tier picker was still offered.
        // The subscription page shows the support they already give and
        // opens the portal to change the amount.
        router.push(`/${locale}/mypage/subscription`);
        return;
      case 'rateLimited':
        setFailure({ kind: choice.kind, reason: 'rateLimited' });
        return;
      case 'invalidChoice':
      case 'sessionCreationFailed':
        setFailure({ kind: choice.kind, reason: 'generic' });
        captureError(new Error(`Checkout session error: ${result.error}`), 'Checkout error');
        return;
      default: {
        // Exhaustive over the action's error codes, so a new code is a
        // compile error here instead of silently joining a branch above.
        const _exhaustive: never = result.error;
        void _exhaustive;
      }
    }
  }

  function failureMessage(kind: SupportChoice['kind']) {
    if (failure?.kind !== kind) return null;
    return (
      <p role="alert" className="mt-3 text-sm text-destructive">
        {failure.reason === 'rateLimited' ? t('error.rateLimited') : t('error.generic')}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <section
        aria-labelledby={monthlyHeadingId}
        className="rounded-xl border border-border bg-card p-6"
      >
        <h2 id={monthlyHeadingId} className="text-lg font-semibold">
          {t('monthly.heading')}
        </h2>

        {isMonthlySupporter ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-foreground">{t('monthly.supporting')}</p>
            <Link
              href={`/${locale}/mypage/subscription`}
              className="block w-full rounded-lg border border-border bg-card px-4 py-2.5 text-center text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              {t('monthly.manage')}
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <fieldset>
              <legend className="sr-only">{t('monthly.heading')}</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {MONTHLY_SUPPORT_PRESETS.map((preset) => (
                  <label key={preset} className="block cursor-pointer">
                    <input
                      type="radio"
                      name="monthly-support-amount"
                      value={preset}
                      checked={monthlyAmount === preset}
                      onChange={() => setMonthlyAmountText(String(preset))}
                      className="peer sr-only"
                    />
                    <span className="flex items-baseline justify-center gap-1 rounded-lg border border-border px-4 py-2.5 transition-colors hover:bg-muted peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2">
                      <span className="text-lg font-bold">{formatUsd(preset)}</span>
                      <span className="text-xs text-muted-foreground">{t('monthly.perMonth')}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor={monthlyAmountInputId} className="text-sm font-medium">
                {t('monthly.customLabel')}
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="text-lg font-bold" aria-hidden="true">
                  $
                </span>
                <input
                  id={monthlyAmountInputId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={monthlyAmountText}
                  onChange={(event) => setMonthlyAmountText(event.target.value.trim())}
                  aria-invalid={showsAmountError}
                  aria-describedby={monthlyAmountHintId}
                  className="w-28 rounded-lg border border-border bg-card px-3 py-2 text-lg font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-invalid:border-destructive"
                />
                <span className="text-sm text-muted-foreground">{t('monthly.perMonth')}</span>
              </div>
              <p
                id={monthlyAmountHintId}
                className={`mt-1.5 text-xs ${showsAmountError ? 'text-destructive' : 'text-muted-foreground'}`}
              >
                {t('monthly.amountHint', {
                  min: formatUsd(MIN_MONTHLY_SUPPORT_USD),
                  max: formatUsd(MAX_MONTHLY_SUPPORT_USD),
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (monthlyAmount !== null) {
                  void startCheckout({ kind: 'monthly', amountUsd: monthlyAmount });
                }
              }}
              disabled={isStarting || monthlyAmount === null}
              className={PRIMARY_BUTTON_CLASS}
            >
              {monthlyAmount === null
                ? t('monthly.heading')
                : t('monthly.start', { amount: formatUsd(monthlyAmount) })}
            </button>
            {failureMessage('monthly')}
          </div>
        )}
      </section>

      <section
        aria-labelledby={oneTimeHeadingId}
        className="rounded-xl border border-border bg-card p-6"
      >
        <h2 id={oneTimeHeadingId} className="text-lg font-semibold">
          {t('oneTime.heading')}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{t('oneTime.description')}</p>
        <button
          type="button"
          onClick={() => startCheckout({ kind: 'oneTime' })}
          disabled={isStarting}
          className={`mt-4 ${PRIMARY_BUTTON_CLASS}`}
        >
          {t('oneTime.button')}
        </button>
        {failureMessage('oneTime')}
      </section>
    </div>
  );
}
