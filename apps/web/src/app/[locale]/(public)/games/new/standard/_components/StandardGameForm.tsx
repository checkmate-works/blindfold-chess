'use client';

import { useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { Side } from '@blindfold-chess/types';

import { engineConfigToUrlParams } from '@/lib/engines';
import type { MaiaEngineAccess } from '@/lib/users/can-use-maia';

import { ColorSelector } from '@/app/[locale]/(public)/games/new/_components/ColorSelector';
import { EngineSelector } from '@/app/[locale]/(public)/games/new/_components/EngineSelector';
import { GameLaunchModals } from '@/app/[locale]/(public)/games/new/_components/GameLaunchModals';
import { RankGoalButton } from '@/app/[locale]/(public)/games/new/_components/RankGoalButton';
import { SkillLevelSelector } from '@/app/[locale]/(public)/games/new/_components/SkillLevelSelector';
import { useEngineSelection } from '@/app/[locale]/(public)/games/new/_hooks/use-engine-selection';
import { useLocalGameSettings } from '@/app/[locale]/(public)/games/new/_hooks/use-local-game-settings';
import { useMaiaGameLaunch } from '@/app/[locale]/(public)/games/new/_hooks/use-maia-game-launch';
import {
  deriveMaiaCardMode,
  initialEngineSelection,
} from '@/app/[locale]/(public)/games/new/_lib/maia-launch';
import { CollapsibleGameSettings } from '@/app/[locale]/(public)/preferences/_components/CollapsibleGameSettings';
import { SectionTitle } from '@/app/[locale]/_components/SectionTitle';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = {
  locale: Locale;
  /**
   * Server-side resolved Maia access (the viewer's level). Drives the engine
   * selector's Maia card.
   */
  maiaAccess: MaiaEngineAccess;
};

export function StandardGameForm({ locale, maiaAccess }: Props) {
  const t = useTranslations('newGame');
  const router = useRouter();
  const searchParams = useSearchParams();
  // The URL prefills the form — `?engine=maia` from a Maia link, and the whole
  // setup (`color`, engine + level, `gamePrefs`) from "Play again" on a
  // finished game. Each is read once as the initial value, not synced: after
  // the first render the selection belongs to the user. See
  // `initialEngineKind` for why a locked card overrides the engine param.
  const [color, setColor] = useState<Side>(() =>
    searchParams.get('color') === 'black' ? 'black' : 'white'
  );

  const maiaCardMode = deriveMaiaCardMode(maiaAccess);
  const [engineDefaults] = useState(() => initialEngineSelection(searchParams, maiaCardMode));
  const {
    engine: engineKind,
    setEngine: setEngineKind,
    skillLevel: stockfishLevel,
    setSkillLevel: setStockfishLevel,
    maiaRating,
    setMaiaRating,
    engineConfig,
  } = useEngineSelection(engineDefaults);

  const { localSettings, handleSettingsChange } = useLocalGameSettings(
    searchParams.get('gamePrefs')
  );

  /**
   * Push the user into the play route with the selected settings. Passed
   * to `useMaiaGameLaunch`, which calls it once any large-download consent
   * has been given.
   */
  const navigateToGame = () => {
    const params = new URLSearchParams({
      color,
      gamePrefs: JSON.stringify(localSettings),
      ...engineConfigToUrlParams(engineConfig),
    });
    router.push(`/${locale}/games/play?${params.toString()}`);
  };

  const launch = useMaiaGameLaunch({ navigateToGame });

  return (
    <div className="space-y-6">
      <ColorSelector value={color} onChange={setColor} />
      <EngineSelector
        value={engineKind}
        onChange={setEngineKind}
        maiaCardMode={maiaCardMode}
        onMaiaLockedClick={launch.openLockedInfo}
      />
      <SkillLevelSelector
        engine={engineKind}
        stockfishLevel={stockfishLevel}
        onStockfishLevelChange={setStockfishLevel}
        maiaRating={maiaRating}
        onMaiaRatingChange={setMaiaRating}
      />

      <SectionTitle>{t('settings')}</SectionTitle>
      <RankGoalButton settings={localSettings} onSettingsChange={handleSettingsChange} />
      <CollapsibleGameSettings
        settings={localSettings}
        onSettingsChange={handleSettingsChange}
        playerSide={color}
      />

      <Button
        onClick={() => launch.start(engineKind)}
        loading={launch.isLoading}
        variant="primary"
        size="lg"
        className="w-full"
      >
        {t('startGame')}
      </Button>

      <GameLaunchModals launch={launch} maiaAccess={maiaAccess} locale={locale} />
    </div>
  );
}
