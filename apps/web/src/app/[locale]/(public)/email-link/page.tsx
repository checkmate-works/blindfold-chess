/**
 * Email Link (メールのリンク, `/email-link`)
 *
 * @description
 * Where the links in the sign-up confirmation, password recovery and
 * email-change emails land. Opening the link uses nothing: its token waits
 * in a cookie, and the button here sends it back to `/auth/callback`, which
 * uses it (why: `@/lib/users/email-link`). With `?error=invalid` the page
 * reports a link that could not be used, to signed-in and signed-out
 * visitors alike, and links to where a new email can be requested.
 *
 * @flow
 * 1. Email link → `GET /auth/callback` parks the token → this page
 * 2. Button → `POST /auth/callback` → `/reset-password`, the account page, …
 * 3. A link that could not be used → this page with `?error=invalid`
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/routing';

import { getOptionalUser } from '@/lib/auth';
import { ACCOUNT_PAGE_PATH } from '@/lib/users/account-page-notice';
import {
  EMAIL_LINK_ERROR_PARAM,
  EMAIL_LINK_INVALID,
  EMAIL_LINK_PATH,
  EMAIL_LINK_TYPE_PARAM,
  type EmailLinkType,
  readEmailLinkType,
} from '@/lib/users/email-link';

import { PageLayout, SectionTitle, SignUpPageTitle } from '@/app/[locale]/_components';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocaleSearchPageProps as Props } from '@/app/[locale]/_lib/types';

import { EmailLinkForm } from './_components';

export const generateStaticParams = generateLocaleStaticParams;

/**
 * Credential surface: opted out of static generation so it keeps the
 * per-request-nonce `'strict-dynamic'` CSP, like `/reset-password`. It also
 * reads the session to pick the invalid state's next step.
 */
export const dynamic = 'force-dynamic';

/**
 * Which email the page is for, and whether it reports a failure. A missing
 * or unknown type (the page opened by hand) is treated as a failure with no
 * email-specific advice.
 */
type View = { type: EmailLinkType | null; invalid: boolean };

async function readView(searchParams: Props['searchParams']): Promise<View> {
  const params = await searchParams;
  const type = readEmailLinkType(params[EMAIL_LINK_TYPE_PARAM]);
  return { type, invalid: type === null || params[EMAIL_LINK_ERROR_PARAM] === EMAIL_LINK_INVALID };
}

function titleKey({ type, invalid }: View): string {
  return invalid || type === null ? 'invalid.title' : `title.${type}`;
}

/**
 * Where a visitor holding an unusable link goes next: somewhere a new email
 * can be requested, or where the confirmation it would have done is no
 * longer needed. A recovery link is how a signed-in user adds a password, so
 * they go back to the account page's button rather than to "forgot
 * password".
 */
function nextStep(type: EmailLinkType | null, signedIn: boolean): { href: string; label: string } {
  switch (type) {
    case 'recovery':
      return signedIn
        ? { href: ACCOUNT_PAGE_PATH, label: 'toAccount' }
        : { href: '/forgot-password', label: 'toForgotPassword' };
    case 'email_change':
      return signedIn
        ? { href: ACCOUNT_PAGE_PATH, label: 'toAccount' }
        : { href: '/sign-in', label: 'toSignIn' };
    case 'signup':
    case null:
      return signedIn
        ? { href: '/mypage', label: 'toMypage' }
        : { href: '/sign-in', label: 'toSignIn' };
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'emailLink',
    path: EMAIL_LINK_PATH.slice(1),
    titleKey: titleKey(await readView(searchParams)),
    omitDescription: true,
    noIndex: true,
  });
}

export default async function EmailLinkPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'emailLink' });
  const view = await readView(searchParams);
  const title = t(titleKey(view));

  if (view.invalid || view.type === null) {
    const step = nextStep(view.type, (await getOptionalUser()) !== null);
    return (
      <PageLayout title={title} locale={locale} breadcrumb={[{ label: title }]}>
        <div className="w-full max-w-sm mx-auto text-center space-y-3">
          <p className="text-foreground">{t('invalid.description')}</p>
          {view.type !== null && (
            <p className="text-sm text-muted-foreground">{t(`invalid.${view.type}`)}</p>
          )}
          <p className="pt-3 text-sm">
            <Link href={step.href} locale={locale} className={TEXT_LINK_CLASSES}>
              {t(`invalid.${step.label}`)}
            </Link>
          </p>
        </div>
      </PageLayout>
    );
  }

  const form = (
    <EmailLinkForm
      type={view.type}
      idleLabel={t(`button.${view.type}`)}
      loadingLabel={t('processing')}
    />
  );

  // A sign-up link is one step of the email sign-up, so it wears that flow's
  // title with the step as its section title, like the steps before and
  // after it ("check your email", the username setup).
  if (view.type === 'signup') {
    const tSignUp = await getTranslations({ locale, namespace: 'signUp' });
    return (
      <PageLayout
        title={<SignUpPageTitle title={tSignUp('title')} badge={tSignUp('freeBadge')} />}
        locale={locale}
        breadcrumb={[{ label: title }]}
      >
        <SectionTitle>{title}</SectionTitle>
        <p className="text-foreground">{t('description.signup')}</p>
        {form}
      </PageLayout>
    );
  }

  return (
    <PageLayout title={title} locale={locale} breadcrumb={[{ label: title }]}>
      <p className="mb-6 text-center text-sm text-muted-foreground">
        {t(`description.${view.type}`)}
      </p>
      {form}
    </PageLayout>
  );
}
