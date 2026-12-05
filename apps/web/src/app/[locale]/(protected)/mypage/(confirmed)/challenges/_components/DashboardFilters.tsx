'use client';

import { PieceSelector, SegmentedControl } from '@/app/_components';
import type { PieceSelection } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { PracticeIcon } from '@blindfold-chess/icons';
import type { BoardOrientation } from '@blindfold-chess/types';

import type { ChallengeMenuType } from '@/lib/db/practice-menu-types';

import { BoardOrientationSelector } from '@/app/[locale]/(public)/practice/(challenge)/_components/BoardOrientationSelector';

import { ORIENTATION_FILTER_MENUS, PIECE_FILTER_MENUS } from '../_lib/keyed-menus';
import type { DatePeriod } from '../_lib/period-utils';
import { selectClassName } from '../_lib/ui-constants';

// Period selection is intentionally restricted to a few fixed ranges.
// Rationale:
// (1) Old data is not a useful reference point for measuring practice progress.
// (2) We plan to run periodic data cleanup, so long-term data retention is not
//     an assumption of this UI.

const DATE_PERIODS: DatePeriod[] = ['thisWeek', 'lastWeek', 'thisMonth', 'lastMonth'];

type MenuOption = {
  value: ChallengeMenuType;
  label: string;
};

type DashboardFiltersProps = {
  selectedPeriod: DatePeriod;
  setSelectedPeriod: (period: DatePeriod) => void;
  selectedMenu: ChallengeMenuType | null;
  setSelectedMenu: (menu: ChallengeMenuType) => void;
  menuOptions: MenuOption[];
  boardOrientationFilter: BoardOrientation;
  setBoardOrientationFilter: (v: BoardOrientation) => void;
  pieceFilter: PieceSelection;
  handlePieceSelect: (piece: PieceSelection) => void;
};

export function DashboardFilters({
  selectedPeriod,
  setSelectedPeriod,
  selectedMenu,
  setSelectedMenu,
  menuOptions,
  boardOrientationFilter,
  setBoardOrientationFilter,
  pieceFilter,
  handlePieceSelect,
}: DashboardFiltersProps) {
  const t = useTranslations('Mypage');

  return (
    <>
      {/* The four periods are short and fixed, so they stay in view as one
          row of buttons; the challenges, which vary with the period and can
          be many, keep a select. The app's records screen splits them the
          same way. */}
      <div className="w-full sm:w-96">
        <SegmentedControl<DatePeriod>
          options={DATE_PERIODS.map((period) => ({
            value: period,
            // Mypage.periods.<DatePeriod>: Mypage.periods.thisWeek, Mypage.periods.lastWeek, Mypage.periods.thisMonth, Mypage.periods.lastMonth (DATE_PERIODS)
            label: t(`periods.${period}`),
          }))}
          value={selectedPeriod}
          onChange={setSelectedPeriod}
          ariaLabel={t('filters.period')}
        />
      </div>

      {menuOptions.length > 0 && (
        // The selected challenge's icon leads its select, so which challenge
        // the numbers below belong to can be told at a glance; an <option>
        // cannot hold a picture, so the tile changes with the selection
        // instead. The tile is 36px inside the select's 38px row, so the
        // row is the height `PeriodSelectorSkeleton` reserves for it.
        <div className="flex w-full items-center gap-2 sm:w-64">
          {selectedMenu && (
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
              data-testid="records-menu-icon"
            >
              <PracticeIcon name={selectedMenu} size={22} aria-hidden="true" />
            </span>
          )}
          <select
            value={selectedMenu ?? ''}
            onChange={(e) => setSelectedMenu(e.target.value as ChallengeMenuType)}
            className={`block min-w-0 flex-1 ${selectClassName}`}
          >
            {menuOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedMenu && ORIENTATION_FILTER_MENUS.has(selectedMenu) && (
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <label className="text-sm font-medium text-muted-foreground whitespace-nowrap">
            {t('filters.boardOrientation')}
          </label>
          <BoardOrientationSelector
            value={boardOrientationFilter}
            onChange={setBoardOrientationFilter}
            labels={{
              title: t('filters.boardOrientation'),
              white: t('filters.white'),
              black: t('filters.black'),
              random: t('filters.random'),
            }}
            size="compact"
            hideLabel
            hideOptionLabels
          />
        </div>
      )}

      {selectedMenu && PIECE_FILTER_MENUS.has(selectedMenu) && (
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <label className="text-sm font-medium text-muted-foreground whitespace-nowrap">
            {t('filters.selectedPiece')}
          </label>
          <PieceSelector
            selected={pieceFilter}
            onSelect={handlePieceSelect}
            // Mypage.filters.pieces.<PieceSelection>: Mypage.filters.pieces.k, Mypage.filters.pieces.q, Mypage.filters.pieces.r, Mypage.filters.pieces.b, Mypage.filters.pieces.n, Mypage.filters.pieces.random
            getLabel={(s) => t(`filters.pieces.${s}`)}
          />
        </div>
      )}
    </>
  );
}
