'use client';

import { useRouter } from 'next/navigation';

import { BoardFrame, BoardSkeleton, Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { validateFenFormat as validateFEN } from '@blindfold-chess/features/chess-core/fen';
import { PRESET_POSITIONS } from '@blindfold-chess/features/fen-practice';
import { FaPlay } from 'react-icons/fa';

import { ArticleIcon } from '@/app/[locale]/(public)/learn/_lib/article-icons';
import { CardLink, SectionTitle } from '@/app/[locale]/_components';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';
import { TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import { useFenSettings } from '../_hooks/use-fen-settings';
import { CustomFenSection } from './CustomFenSection';
import { PresetProblemSection } from './PresetProblemSection';

type Props = {
  locale: Locale;
};

export function FenSetup({ locale }: Props) {
  const t = useTranslations('practice.fen');
  const router = useRouter();
  const { preferences, isLoaded } = useGamePreferences();

  const {
    problemCount,
    setProblemCount,
    shuffleProblems,
    setShuffleProblems,
    useCustomFen,
    setUseCustomFen,
    customFenInput,
    setCustomFenInput,
    customFenError,
    customFenCount,
    presetCount,
  } = useFenSettings();

  const handleStart = () => {
    const params = new URLSearchParams();
    params.set('shuffle', shuffleProblems ? '1' : '0');

    if (useCustomFen) {
      const fens = customFenInput
        .trim()
        .split('\n')
        .filter((line: string) => line.trim());

      if (fens.length === 0 || fens.some((fen: string) => !validateFEN(fen.trim()))) {
        return;
      }

      const encoded = btoa(fens.join('\n'));
      params.set('problems', encoded);
      const effectiveCount = Math.min(problemCount, fens.length);
      params.set('count', effectiveCount.toString());
      params.set('source', 'custom');
    } else {
      const presetFens = PRESET_POSITIONS.map((p) => p.fen);
      const encoded = btoa(presetFens.join('\n'));
      params.set('problems', encoded);
      const effectiveCount = Math.min(problemCount, presetFens.length);
      params.set('count', effectiveCount.toString());
      params.set('source', 'preset');
    }

    router.push(`/${locale}/practice/fen/session?${params.toString()}#fen-session`);
  };

  return (
    <>
      <div className="mb-8" data-tour-id="fen-intro">
        <div className="space-y-6">
          {/* Problem Source */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-2">
              {t('problemSource')}
            </label>
            <div className="flex rounded-lg bg-secondary p-1">
              <button
                type="button"
                onClick={() => setUseCustomFen(false)}
                className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                  !useCustomFen
                    ? 'bg-card text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('presetProblems')}
              </button>
              <button
                type="button"
                onClick={() => setUseCustomFen(true)}
                className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                  useCustomFen
                    ? 'bg-card text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('enterFen')}
              </button>
            </div>
          </div>

          {!useCustomFen &&
            (!isLoaded ? (
              <BoardFrame>
                <BoardSkeleton />
              </BoardFrame>
            ) : (
              <PresetProblemSection
                problemCount={problemCount}
                presetCount={presetCount}
                shuffleProblems={shuffleProblems}
                boardTheme={preferences.boardTheme}
                onProblemCountChange={setProblemCount}
                onShuffleChange={setShuffleProblems}
              />
            ))}

          {useCustomFen && (
            <CustomFenSection
              customFenInput={customFenInput}
              customFenError={customFenError}
              customFenCount={customFenCount}
              problemCount={problemCount}
              shuffleProblems={shuffleProblems}
              onCustomFenInputChange={setCustomFenInput}
              onProblemCountChange={setProblemCount}
              onShuffleChange={setShuffleProblems}
            />
          )}
        </div>

        <Button
          onClick={handleStart}
          disabled={useCustomFen && (customFenError !== null || !customFenInput.trim())}
          variant="primary"
          size="lg"
          className="w-full mt-6"
          icon={<FaPlay />}
        >
          {t('start')}
        </Button>

        <div className="mt-4 text-center">
          <Link
            href="/practice/fen/tutorial"
            locale={locale}
            className={`text-sm ${TEXT_LINK_MUTED_CLASSES}`}
          >
            {t('viewTutorial')}
          </Link>
        </div>
      </div>

      <div className="mt-8 space-y-3">
        <SectionTitle>{t('requiredKnowledge')}</SectionTitle>
        <CardLink
          href="/learn/notation/fen-notation"
          icon={<ArticleIcon slug="fen-notation" />}
          title={t('viewArticle')}
          description={t('articleDescription')}
          locale={locale}
        />
      </div>
    </>
  );
}
