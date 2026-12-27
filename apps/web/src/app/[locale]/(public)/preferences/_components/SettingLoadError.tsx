'use client';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

/** What a preferences panel shows in place of its rows when their values could not be read. */
export function SettingLoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('Preferences');
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 py-3">
      <p className="text-sm text-muted-foreground">{t('loadFailed')}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t('retry')}
      </Button>
    </div>
  );
}
