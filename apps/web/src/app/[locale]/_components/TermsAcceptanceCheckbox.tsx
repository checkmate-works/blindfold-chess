'use client';

import Link from 'next/link';

import { useSafeTranslations } from '@/i18n/use-safe-translations';

import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';

export function TermsAcceptanceCheckbox({
  checked,
  onChange,
  locale,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  locale: string;
}) {
  const t = useSafeTranslations('Common');
  return (
    <div className="space-y-2">
      <Link
        href={`/${locale}/terms`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary underline"
      >
        {t('termsConsent.termsLink')}
      </Link>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        {t('termsConsent.checkbox', { version: CURRENT_TERMS_VERSION })}
      </label>
    </div>
  );
}
