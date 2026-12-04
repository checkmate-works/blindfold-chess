'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { FiCheck } from 'react-icons/fi';

import { withReturnPath } from '@/lib/auth-return-path';
import { captureError } from '@/lib/sentry/capture-error';

import { createSupportCheckout } from '@/app/[locale]/(protected)/mypage/(confirmed)/subscription/_actions/createSupportCheckout';

type BaseProps = {
  name: string;
  price: string;
  priceUnit?: string;
  features: string[];
  isCurrent: boolean;
  currentLabel: string;
};

type FreePlanProps = BaseProps & {
  variant: 'free';
};

type PaidPlanProps = BaseProps & {
  variant: 'paid';
  ctaLabel: string;
  locale: string;
  isAuthenticated: boolean;
  ctaHref?: string;
};

type Props = FreePlanProps | PaidPlanProps;

export function PricingCard(props: Props) {
  const { name, price, priceUnit, features, isCurrent, currentLabel } = props;
  const router = useRouter();

  async function handleSubscribe() {
    if (props.variant !== 'paid') return;
    // `?returnTo=` was never read by anything; the parameter the sign-in
    // flow acts on is `?next=`. A guest tapping "subscribe" used to be
    // dropped on mypage and had to find their way back to pricing.
    const signInUrl = withReturnPath(`/${props.locale}/sign-in`, `/${props.locale}/pricing`);
    if (!props.isAuthenticated) {
      router.push(signInUrl);
      return;
    }
    const result = await createSupportCheckout(props.locale, { kind: 'monthly', tier: 1 });
    if (!result || !('error' in result)) {
      // Success redirects to Stripe from inside the Server Action.
      return;
    }
    switch (result.error) {
      case 'signInRequired':
        // The session lapsed between render and click; same destination the
        // guest branch above uses, so signing in resumes here.
        router.push(signInUrl);
        return;
      case 'banned':
        // Mirrors the `(protected)` layout, which sends a banned user to the
        // same page instead of rendering mypage.
        router.push(`/${props.locale}/banned`);
        return;
      case 'alreadySubscribed':
        // This tab rendered before the subscription existed (or the cached
        // status had not caught up), so the button was still offered. The
        // subscription page shows the plan they already have and opens the
        // portal for changes.
        router.push(`/${props.locale}/mypage/subscription`);
        return;
      case 'rateLimited':
      case 'invalidChoice':
      case 'sessionCreationFailed':
        captureError(new Error(`Checkout session error: ${result.error}`), 'Checkout error');
        return;
      default: {
        // Exhaustive over the action's error codes, so a new code is a
        // compile error here instead of silently joining the branch above.
        const _exhaustive: never = result.error;
        void _exhaustive;
      }
    }
  }

  return (
    <div
      className={`relative flex flex-col rounded-xl bg-card p-6 ${
        isCurrent ? 'border-2 border-primary' : 'border border-border'
      }`}
    >
      {isCurrent && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
          {currentLabel}
        </span>
      )}

      <h3 className="text-lg font-semibold">{name}</h3>
      <div className="mt-4 flex items-baseline gap-1">
        <span className="text-3xl font-bold">{price}</span>
        {priceUnit && <span className="text-muted-foreground">{priceUnit}</span>}
      </div>

      <ul className="mt-6 flex-1 space-y-3">
        {features.map((feature, i) => (
          <li key={i} className="flex items-start gap-2">
            <FiCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span className="text-sm text-foreground">{feature}</span>
          </li>
        ))}
      </ul>

      {props.variant === 'paid' &&
        props.ctaLabel &&
        (props.ctaHref ? (
          <Link
            href={props.ctaHref}
            className="mt-6 block w-full rounded-lg bg-primary px-4 py-2.5 text-center text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            {props.ctaLabel}
          </Link>
        ) : (
          <button
            onClick={handleSubscribe}
            className="mt-6 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            {props.ctaLabel}
          </button>
        ))}
    </div>
  );
}
