'use client';

import { AuthField } from '@/app/_components/AuthFormFields';
import { MIN_PASSWORD_LENGTH } from '@/config';

type Props = {
  password: string;
  onPasswordChange: (value: string) => void;
  confirmPassword: string;
  onConfirmPasswordChange: (value: string) => void;
  labels: {
    password: string;
    passwordPlaceholder: string;
    confirmPassword: string;
    confirmPasswordPlaceholder: string;
  };
  /**
   * The rejection each field owns, shown under it: a password rule under
   * the password, a mismatch under the confirmation. The ids the form's
   * errors name are `password` and `confirmPassword`.
   */
  errors?: { password?: string | null; confirmPassword?: string | null };
};

/**
 * The password + confirmation pair for setting a *new* password — sign-up and
 * password reset.
 *
 * `autoComplete="new-password"` on both is what stops a password manager
 * offering the existing credential and prompts it to generate one instead; the
 * sign-in form deliberately uses `current-password` and is not this component.
 * Keeping the pair together also keeps `minLength` on both fields, which is
 * the browser-side half of the strength rule the server re-checks.
 */
export function NewPasswordFields({
  password,
  onPasswordChange,
  confirmPassword,
  onConfirmPasswordChange,
  labels,
  errors = {},
}: Props) {
  return (
    <>
      <AuthField
        id="password"
        type="password"
        label={labels.password}
        value={password}
        onChange={onPasswordChange}
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        placeholder={labels.passwordPlaceholder}
        error={errors.password ?? null}
      />

      <AuthField
        id="confirmPassword"
        type="password"
        label={labels.confirmPassword}
        value={confirmPassword}
        onChange={onConfirmPasswordChange}
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        placeholder={labels.confirmPasswordPlaceholder}
        error={errors.confirmPassword ?? null}
      />
    </>
  );
}
