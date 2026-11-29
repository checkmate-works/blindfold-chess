'use client';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FaPlay } from 'react-icons/fa';

import { SegmentedControl } from '@/app/[locale]/(public)/practice/_components/SegmentedControl';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { usePositionMemorySettings } from '../../_hooks/use-position-memory-settings';
import {
  type DisplayMode,
  MAX_TIME_LIMIT,
  MIN_TIME_LIMIT,
  TIME_LIMIT_STEP,
} from '../../_lib/session-config';

type Props = {
  /**
   * Locale-relative session route this form starts (without query string),
   * e.g. `/practice/position-memory/<id>/session` for a saved position or
   * `/practice/position-memory/custom/<token>/session` for an instant one.
   * The i18n router prepends the locale.
   */
  sessionPath: string;
  locale: string;
};

export function PositionStartForm({ sessionPath, locale }: Props) {
  const { settings, updateSettings } = usePositionMemorySettings();
  const { timeLimit, displayMode } = settings;
  const router = useRouter();
  const t = useTranslations('practice.positionMemory.detail');

  const handleStart = () => {
    const params = new URLSearchParams({
      timeLimit: String(timeLimit),
      displayMode,
    });
    router.push(`${sessionPath}?${params.toString()}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <label className="block text-sm font-medium text-foreground mb-2">{t('displayMode')}</label>
        <SegmentedControl<DisplayMode>
          options={[
            { value: 'board', label: t('displayModeBoard') },
            { value: 'text', label: t('displayModeText') },
          ]}
          value={displayMode}
          onChange={(next: DisplayMode) => updateSettings({ displayMode: next })}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-foreground mb-2">
          {t('timeLimit')}: {t('seconds', { count: timeLimit })}
        </label>
        <input
          type="range"
          min={MIN_TIME_LIMIT}
          max={MAX_TIME_LIMIT}
          step={TIME_LIMIT_STEP}
          value={timeLimit}
          onChange={(e) => updateSettings({ timeLimit: Number(e.target.value) })}
          className="w-full h-2 bg-secondary rounded-md appearance-none cursor-pointer accent-foreground"
        />
        <div className="flex justify-between text-xs text-muted-foreground mt-1">
          <span>{MIN_TIME_LIMIT}</span>
          <span>{MAX_TIME_LIMIT}</span>
        </div>
      </div>

      <Button onClick={handleStart} variant="primary" size="lg" icon={<FaPlay />} fullWidth>
        {t('start')}
      </Button>

      <div className="text-center">
        <Link
          href="/practice/position-memory/tutorial"
          locale={locale}
          className={`text-sm ${TEXT_LINK_CLASSES}`}
        >
          {t('tutorialLink')}
        </Link>
      </div>
    </div>
  );
}
