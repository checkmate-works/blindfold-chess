'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { AuthField, AuthSubmitButton } from '@/app/_components/AuthFormFields';
import { AuthFormLayout } from '@/app/_components/AuthFormLayout';
import { MIN_PASSWORD_LENGTH } from '@/config';
import { useSafeLocale as useLocale } from '@/i18n/use-safe-locale';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { getPasswordValidationError, resolvePasswordSubmitError } from '@/lib/validations/password';

import { NewPasswordFields } from '@/app/[locale]/(public)/_components/NewPasswordFields';
import {
  type AuthSubmitError,
  useAuthSubmit,
} from '@/app/[locale]/(public)/_hooks/use-auth-submit';

import { signUp } from '../_actions/signUp';

type Props = {
  /**
   * Internal path to return to after the email is confirmed (validated upstream
   * by `resolveReturnPath`). Threaded into the confirmation link's `emailRedirectTo`
   * so `/auth/callback` lands the new user back on the CTA-gated page.
   */
  next?: string;
};

export function EmailSignUpForm({ next }: Props) {
  const t = useTranslations('signUp');
  const tPassword = useTranslations('validation.password');
  const locale = useLocale();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // A password rule is the password field's error, a mismatch the
  // confirmation's; a rate limit or any other failure is the form's.
  const { error, fieldError, clearError, isLoading, handleSubmit } = useAuthSubmit({
    action: () => signUp(email, password, next),
    validate: () => {
      if (password !== confirmPassword) {
        return { field: 'confirmPassword', message: t('passwordMismatch') };
      }
      const passwordError = getPasswordValidationError(password);
      if (passwordError) {
        return {
          field: 'password',
          message: tPassword(passwordError, { minLength: MIN_PASSWORD_LENGTH }),
        };
      }
      return null;
    },
    resolveError: (e) =>
      resolvePasswordSubmitError<AuthSubmitError>(e, {
        onPasswordError: (key) => ({
          field: 'password',
          message: tPassword(key, { minLength: MIN_PASSWORD_LENGTH }),
        }),
        onRateLimited: () => t('rateLimited'),
        onOther: () => t('emailSignUpError'),
      }),
    onSuccess: () => {
      router.push(`/${locale}/sign-up/verify-email?email=${encodeURIComponent(email)}`);
    },
  });

  return (
    <AuthFormLayout onSubmit={handleSubmit} error={error}>
      <AuthField
        id="email"
        type="email"
        label={t('emailLabel')}
        value={email}
        onChange={(value) => {
          setEmail(value);
          clearError();
        }}
        autoComplete="email"
        placeholder={t('emailPlaceholder')}
      />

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
        idleLabel={t('emailSignUp')}
        loadingLabel={t('emailSignUpLoading')}
      />
    </AuthFormLayout>
  );
}
