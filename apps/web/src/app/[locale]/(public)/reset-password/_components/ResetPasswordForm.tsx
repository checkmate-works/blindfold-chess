'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { AuthSubmitButton } from '@/app/_components/AuthFormFields';
import { AuthFormLayout } from '@/app/_components/AuthFormLayout';
import { MIN_PASSWORD_LENGTH } from '@/config';
import { useSafeLocale as useLocale } from '@/i18n/use-safe-locale';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { resolvePasswordSubmitError } from '@/lib/validations/password';

import { NewPasswordFields } from '@/app/[locale]/(public)/_components/NewPasswordFields';
import {
  type AuthSubmitError,
  useAuthSubmit,
} from '@/app/[locale]/(public)/_hooks/use-auth-submit';

import { resetPassword } from '../_actions/resetPassword';

/**
 * New-password form for `/reset-password`.
 *
 * `afterSignUp` is the step after a sign-up confirmed in a browser that did
 * not register: the account has no usable password yet. It changes the
 * submit label and sends the user on to the username setup directly. Sending
 * them to `/mypage` instead would bounce a user without a profile through the
 * `(confirmed)` layout's server-side redirect to the username setup, and a
 * redirect thrown beneath the `(protected)` layout's Suspense boundary
 * intermittently fails hydration ("Rendered more hooks than during the
 * previous render") on exactly that navigation.
 */
export function ResetPasswordForm({ afterSignUp = false }: { afterSignUp?: boolean }) {
  const t = useTranslations('resetPassword');
  const tPassword = useTranslations('validation.password');
  const locale = useLocale();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // A password rule is the password field's error, a mismatch the
  // confirmation's; a rate limit or any other failure is the form's.
  const { error, fieldError, clearError, isLoading, handleSubmit } = useAuthSubmit({
    action: () => resetPassword(password),
    validate: () =>
      password !== confirmPassword
        ? { field: 'confirmPassword', message: t('passwordMismatch') }
        : null,
    resolveError: (e) =>
      resolvePasswordSubmitError<AuthSubmitError>(e, {
        onPasswordError: (key) => ({
          field: 'password',
          message: tPassword(key, { minLength: MIN_PASSWORD_LENGTH }),
        }),
        onRateLimited: () => t('rateLimited'),
        onOther: () => t('error'),
      }),
    onSuccess: () => {
      router.push(
        afterSignUp
          ? `/${locale}/mypage/setup-username`
          : `/${locale}/mypage?toast=password_reset_success`
      );
    },
  });

  return (
    <AuthFormLayout onSubmit={handleSubmit} error={error}>
      <NewPasswordFields
        password={password}
        onPasswordChange={(value) => {
          setPassword(value);
          clearError();
        }}
        confirmPassword={confirmPassword}
        onConfirmPasswordChange={(value) => {
          setConfirmPassword(value);
          clearError();
        }}
        errors={{
          password: fieldError('password'),
          confirmPassword: fieldError('confirmPassword'),
        }}
        labels={{
          password: t('passwordLabel'),
          passwordPlaceholder: t('passwordPlaceholder'),
          confirmPassword: t('confirmPasswordLabel'),
          confirmPasswordPlaceholder: t('confirmPasswordPlaceholder'),
        }}
      />

      <AuthSubmitButton
        isLoading={isLoading}
        idleLabel={afterSignUp ? t('afterSignUp.submit') : t('submit')}
        loadingLabel={t('submitLoading')}
      />
    </AuthFormLayout>
  );
}
