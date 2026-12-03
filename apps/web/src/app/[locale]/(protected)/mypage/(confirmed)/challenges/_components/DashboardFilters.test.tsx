import { practiceIconData } from '@blindfold-chess/icons/data';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ChallengeMenuType } from '@/lib/db/practice-menu-types';

import { GamePreferencesProvider } from '@/app/[locale]/_contexts/GamePreferencesContext';

import { DashboardFilters } from './DashboardFilters';

vi.mock('@/i18n/use-safe-translations');

function renderFilters(selectedMenu: ChallengeMenuType | null) {
  return render(
    <GamePreferencesProvider>
      <DashboardFilters
        selectedPeriod="thisWeek"
        setSelectedPeriod={() => {}}
        selectedMenu={selectedMenu}
        setSelectedMenu={() => {}}
        menuOptions={[
          { value: 'route_planner', label: 'Route Planner' },
          { value: 'square_colors', label: 'Square Colors' },
        ]}
        boardOrientationFilter="white"
        setBoardOrientationFilter={() => {}}
        pieceFilter="random"
        handlePieceSelect={() => {}}
      />
    </GamePreferencesProvider>
  );
}

/** The `d` of every path the icon tile draws. */
function drawnPaths() {
  return Array.from(screen.getByTestId('records-menu-icon').querySelectorAll('path')).map((path) =>
    path.getAttribute('d')
  );
}

describe('DashboardFilters', () => {
  it("leads the challenge select with the selected challenge's icon", () => {
    renderFilters('route_planner');
    expect(drawnPaths()).toEqual(practiceIconData.route_planner.paths);
  });

  it('draws the other icon when another challenge is selected', () => {
    renderFilters('square_colors');
    expect(drawnPaths()).toEqual(practiceIconData.square_colors.paths);
  });

  it('hides the icon from assistive technology, which reads the select', () => {
    renderFilters('route_planner');
    expect(screen.getByTestId('records-menu-icon').querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true'
    );
  });

  it('draws no tile while no challenge is selected', () => {
    renderFilters(null);
    expect(screen.queryByTestId('records-menu-icon')).toBeNull();
  });
});
