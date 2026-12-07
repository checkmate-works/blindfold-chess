'use client';

import { CorrectMark, IncorrectMark } from '@/app/_components/ToneIcons';
import { ChessPiece } from '@/app/_components/chess/ChessPiece';
import type { PieceSelection } from '@/app/_components/practice/PieceSelector';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { PracticeHowToPlaySection } from '@/app/[locale]/(public)/practice/(challenge)/_components/PracticeHowToPlaySection';
import { PracticeSetupActions } from '@/app/[locale]/(public)/practice/(challenge)/_components/PracticeSetupActions';
import { SectionTitle } from '@/app/[locale]/_components';
import type { Locale } from '@/app/[locale]/_lib/types';

import { PIECE_TYPE_TO_NAME } from '../_lib/query-params';
import { LegalMovesSettings } from './LegalMovesSettings';

type Props = {
  locale: Locale;
  pieceSelection: PieceSelection;
  onPieceSelect: (selection: PieceSelection) => void;
};

export function LegalMovesSetup({ locale, pieceSelection, onPieceSelect }: Props) {
  const t = useTranslations('practice.legalMoves');

  const pieceName =
    pieceSelection === 'random' ? 'random' : (PIECE_TYPE_TO_NAME[pieceSelection] ?? 'random');

  return (
    <div>
      <PracticeHowToPlaySection title={t('howToPlayTitle')} description={t('howToPlayDescription')}>
        <div className="text-lg font-bold text-foreground mb-3">
          {t('questionFormat', { from: 'e2', to: 'e4' })}
        </div>
        <div className="mb-4 flex justify-center">
          <ChessPiece type="n" color="w" size={48} />
        </div>
        <div className="grid grid-cols-2 gap-3 max-w-[240px] mx-auto">
          <button
            disabled
            className="px-4 py-2 bg-success/10 text-success border border-success/30 rounded-md font-medium transition-colors flex items-center justify-center gap-1 opacity-50 cursor-not-allowed"
          >
            <CorrectMark size={18} />
            <span className="text-sm whitespace-nowrap">{t('legal')}</span>
          </button>
          <button
            disabled
            className="px-4 py-2 bg-destructive/10 text-destructive border border-destructive/30 rounded-md font-medium transition-colors flex items-center justify-center gap-1 opacity-50 cursor-not-allowed"
          >
            <IncorrectMark size={18} />
            <span className="text-sm whitespace-nowrap">{t('illegal')}</span>
          </button>
        </div>
      </PracticeHowToPlaySection>

      <SectionTitle className="mb-4">{t('settings')}</SectionTitle>

      <LegalMovesSettings pieceSelection={pieceSelection} onPieceSelect={onPieceSelect} />

      <PracticeSetupActions
        locale={locale}
        moduleSlug="legal-moves"
        settingsQuery={`piece=${pieceName}`}
        buttonClassName="w-full mt-6"
        challengeTourId="legal-moves-challenge"
        trainingTourId="legal-moves-training"
      />
    </div>
  );
}
