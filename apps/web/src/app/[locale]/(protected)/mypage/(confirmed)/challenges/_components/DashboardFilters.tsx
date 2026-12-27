'use client';

import { FilterChips } from '@/app/_components';
import type { PieceSelection } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { DASHBOARD_PERIODS } from '@blindfold-chess/features/challenge-records';
import { PracticeIcon } from '@blindfold-chess/icons';
import type { BoardOrientation } from '@blindfold-chess/types';

import type { ChallengeMenuType } from '@/lib/db/practice-menu-types';

import type { DatePeriod } from '../_lib/period-utils';
import { selectClassName } from '../_lib/ui-constants';
import { ChallengeKeyFilters } from './ChallengeKeyFilters';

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
          row of chips; the challenges, which vary with the period and can
          be many, keep a select. The app's records screen splits them, and
          draws the chips, the same way. */}
      <FilterChips<DatePeriod>
        options={DASHBOARD_PERIODS.map((period) => ({
          value: period,
          // Mypage.periods.<DatePeriod>: Mypage.periods.thisWeek, Mypage.periods.lastWeek, Mypage.periods.thisMonth, Mypage.periods.lastMonth (DASHBOARD_PERIODS)
          label: t(`periods.${period}`),
        }))}
        selected={selectedPeriod}
        onSelect={setSelectedPeriod}
        ariaLabel={t('filters.period')}
      />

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

      {selectedMenu && (
        <ChallengeKeyFilters
          menu={selectedMenu}
          orientation={boardOrientationFilter}
          onOrientationChange={setBoardOrientationFilter}
          piece={pieceFilter}
          onPieceSelect={handlePieceSelect}
        />
      )}
    </>
  );
}
