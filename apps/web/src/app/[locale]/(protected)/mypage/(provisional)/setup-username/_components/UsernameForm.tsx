'use client';

import type { SubmitEvent } from 'react';
import { useCallback, useState } from 'react';

import { useRouter } from 'next/navigation';

import { Button, FieldError, TextInput, fieldErrorProps } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  USERNAME_MAX_LENGTH,
  generateUsername,
  validateUsername,
} from '@blindfold-chess/features/username';

import { trackSignUp } from '@/lib/analytics/track-sign-up';
import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';
import { DISPLAY_NAME_MAX_LENGTH } from '@/lib/users/profile-limits';

import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { setUsername as setUsernameAction } from '../_actions/setUsername';

type Props = {
  locale: string;
};

export function UsernameForm({ locale }: Props) {
  const t = useTranslations('setupUsername');
  const tCommon = useTranslations('Common');
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getValidationMessage = useCallback(
    (errorKey: string): string => {
      switch (errorKey) {
        case 'too_short':
          return t('validation.tooShort');
        case 'too_long':
          return t('validation.tooLong');
        case 'invalid_format':
          return t('validation.invalidFormat');
        case 'reserved':
          return t('validation.reserved');
        case 'username_taken':
          return t('validation.taken');
        case 'username_already_set':
          return t('validation.alreadySet');
        case 'username_inappropriate':
          return t('validation.usernameInappropriate');
        case 'display_name_inappropriate':
          return t('validation.displayNameInappropriate');
        case 'display_name_impersonation':
          return t('validation.displayNameImpersonation');
        case 'terms_version_mismatch':
          return tCommon('termsConsent.outdated');
        default:
          return t('validation.error');
      }
    },
    [t, tCommon]
  );

  const handleUsernameChange = (value: string) => {
    setUsername(value);
    if (error) {
      setError(null);
    }
  };

  const handleGenerateUsername = () => {
    handleUsernameChange(generateUsername());
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();

    const trimmedUsername = username.trim();
    const validationError = validateUsername(trimmedUsername);
    if (validationError) {
      setError(getValidationMessage(validationError));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await setUsernameAction({
        username: trimmedUsername,
        displayName: displayName.trim() || undefined,
        // The version this page was built with is the one the member was
        // shown and ticked; the server refuses it if a newer one is deployed.
        acceptedTermsVersion: agreedToTerms ? CURRENT_TERMS_VERSION : undefined,
      });

      if ('error' in result) {
        setError(getValidationMessage(result.error));
        setIsSubmitting(false);
        return;
      }

      trackSignUp();
      router.push(`/${locale}/mypage/onboarding`);
    } catch {
      setError(getValidationMessage('unknown'));
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label htmlFor="username" className="block text-sm font-medium text-foreground mb-1">
          {t('usernameLabel')} <span className="text-destructive">*</span>
        </label>
        <p className="text-xs text-muted-foreground mb-2">{t('usernameDescription')}</p>
        <TextInput
          id="username"
          value={username}
          onChange={(e) => handleUsernameChange(e.target.value)}
          placeholder={t('usernamePlaceholder')}
          maxLength={USERNAME_MAX_LENGTH}
          autoFocus
          autoComplete="off"
          invalid={error !== null}
          {...fieldErrorProps('username-error', error)}
        />
        <button
          type="button"
          onClick={handleGenerateUsername}
          className="mt-2 ml-auto block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          {t('generateUsername')}
        </button>
        {/* Every rejection this form has is about the username (the display
            name is optional and unvalidated), so it renders here rather than
            in a banner — via FieldError, which announces it and ties it to
            the input for screen readers. */}
        <FieldError id="username-error" message={error} />
        <ul className="mt-2 list-disc list-inside space-y-0.5">
          <li className="text-xs text-destructive">{t('cannotChange')}</li>
          <li className="text-xs text-muted-foreground">{t('inappropriateWarning')}</li>
          <li className="text-xs text-muted-foreground">{t('usernameHint')}</li>
        </ul>
      </div>

      <div>
        <label htmlFor="displayName" className="block text-sm font-medium text-foreground mb-1">
          {t('displayNameLabel')}
        </label>
        <p className="text-xs text-muted-foreground mb-2">{t('displayNameDescription')}</p>
        <TextInput
          id="displayName"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder={t('displayNamePlaceholder')}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          autoComplete="off"
        />
        <ul className="mt-2 list-disc list-inside">
          <li className="text-xs text-muted-foreground">{t('displayNameCanChange')}</li>
          <li className="text-xs text-muted-foreground">{t('displayNameMaxLength')}</li>
        </ul>
      </div>

      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={agreedToTerms}
          onChange={(e) => setAgreedToTerms(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-border accent-accent"
        />
        <span className="text-sm text-muted-foreground">
          {t('agreeToTermsPrefix')}
          <a
            href={`/${locale}/terms`}
            target="_blank"
            rel="noopener noreferrer"
            className={TEXT_LINK_CLASSES}
          >
            {t('termsLink')}
          </a>
          {t('agreeToTermsSuffix')}
        </span>
      </label>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        disabled={isSubmitting || username.trim().length === 0 || !agreedToTerms}
        loading={isSubmitting}
      >
        {isSubmitting ? t('submitting') : t('submit')}
      </Button>
    </form>
  );
}
