/**
 * Reset Password (パスワードのリセット, `/reset-password`)
 *
 * @description
 * Form that sets a new password from a reset link. With
 * `?mode=after-sign-up` it is instead the step where a newly confirmed user
 * chooses their password (the confirmation came from a browser that did not
 * register, so the registration's password was replaced).
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AFTER_SIGN_UP_MODE, RESET_PASSWORD_MODE_PARAM } from '@/lib/users/sign-up-registration';

import { PageLayout } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocaleSearchPageProps as Props } from '@/app/[locale]/_lib/types';

import { ResetPasswordForm } from './_components';

export const generateStaticParams = generateLocaleStaticParams;

/**
 * Credential-entry surface: deliberately opted OUT of static generation so it
 * keeps the per-request-nonce `'strict-dynamic'` CSP (`src/proxy.ts` serves
 * prerendered content routes a weaker `'unsafe-inline'` script-src, which is
 * the wrong trade for a page that handles account credentials). The
 * `generateStaticParams` export above still feeds the `[locale]` layout.
 */
export const dynamic = 'force-dynamic';

/**
 * Whether the page is in the after-sign-up mode: the visitor confirmed a
 * registration in a browser other than the one that registered, so
 * `/auth/callback` replaced the registration's password and sent them here
 * to choose their own (see `@/lib/users/sign-up-registration`). `mode` can
 * arrive as an array; only a single string value counts.
 */
async function isAfterSignUp(searchParams: Props['searchParams']): Promise<boolean> {
  const mode = (await searchParams)[RESET_PASSWORD_MODE_PARAM];
  return mode === AFTER_SIGN_UP_MODE;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'resetPassword',
    path: 'reset-password',
    titleKey: (await isAfterSignUp(searchParams)) ? 'afterSignUp.title' : 'title',
    omitDescription: true,
  });
}

export default async function ResetPasswordPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'resetPassword' });
  const afterSignUp = await isAfterSignUp(searchParams);
  const title = afterSignUp ? t('afterSignUp.title') : t('title');

  return (
    <PageLayout title={title} locale={locale} breadcrumb={[{ label: title }]}>
      <p className="text-center text-sm text-muted-foreground">
        {afterSignUp ? t('afterSignUp.description') : t('description')}
      </p>
      <ResetPasswordForm afterSignUp={afterSignUp} />
    </PageLayout>
  );
}
