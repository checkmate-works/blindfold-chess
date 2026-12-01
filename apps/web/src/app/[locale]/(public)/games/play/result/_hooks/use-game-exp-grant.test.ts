import type { GameStats } from '@blindfold-chess/features/game-record';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Game } from '@/lib/games/saved-game-types';
import { captureError } from '@/lib/sentry/capture-error';

import { useGameExpGrant } from './use-game-exp-grant';

const mockSaveGameResult = vi.fn();
vi.mock('../_actions/save-game-result', () => ({
  saveGameResult: (...args: unknown[]) => mockSaveGameResult(...args),
}));

vi.mock('@/lib/sentry/capture-error');

const game = {
  status: 'win',
  engineConfig: { kind: 'stockfish', skillLevel: 5 },
  moves: ['e4', 'e5'],
} as unknown as Game;
const stats = { totalMoves: 20, aidedMoves: 2 } as GameStats;

function renderGrant() {
  return renderHook(() =>
    useGameExpGrant({ gameId: 'g1', game, stats, isAuthenticated: true, initialExp: null })
  );
}

describe('useGameExpGrant', () => {
  beforeEach(() => {
    mockSaveGameResult.mockReset();
    vi.mocked(captureError).mockReset();
  });

  it('shows the granted Exp', async () => {
    const exp = { amount: 30 };
    mockSaveGameResult.mockResolvedValue({ success: true, exp });

    const { result } = renderGrant();

    await waitFor(() => expect(result.current.exp).toEqual(exp));
    expect(vi.mocked(captureError)).not.toHaveBeenCalled();
  });

  it('sends rank evidence for a gradable win and returns the ranks it granted', async () => {
    const granted = [{ slug: '1kyu', level: 6, color: 'brown' }];
    mockSaveGameResult.mockResolvedValue({ success: true, grantedRanks: granted });
    const gradable = {
      ...game,
      gamePreferences: {
        boardVisibility: 'never',
        showOwnPieces: true,
        showOpponentPieces: true,
        pieceShapeMode: 'normal',
        pieceColors: 'normal',
      },
      operationTotals: { peeks: 0, movePeeks: 0, undos: 0, invalidMoves: 0 },
    } as unknown as Game;

    const { result } = renderHook(() =>
      useGameExpGrant({
        gameId: 'g1',
        game: gradable,
        stats,
        isAuthenticated: true,
        initialExp: null,
      })
    );

    await waitFor(() => expect(result.current.grantedRanks).toEqual(granted));
    expect(mockSaveGameResult.mock.calls[0][0].rankEvidence).toMatchObject({
      moveCount: 2,
      playSettings: { boardVisibility: 'never' },
      operationTotals: { peeks: 0 },
      startingFen: null,
      setupPlies: null,
    });
  });

  it('sends no rank evidence for a win without a settings snapshot', async () => {
    mockSaveGameResult.mockResolvedValue({ success: true });

    renderGrant();

    await waitFor(() => expect(mockSaveGameResult).toHaveBeenCalledTimes(1));
    expect(mockSaveGameResult.mock.calls[0][0]).not.toHaveProperty('rankEvidence');
  });

  it('reports a failed grant without surfacing it to the screen', async () => {
    const error = new Error('network down');
    mockSaveGameResult.mockRejectedValue(error);

    const { result } = renderGrant();

    await waitFor(() =>
      expect(vi.mocked(captureError)).toHaveBeenCalledWith(
        error,
        '[useGameExpGrant] saveGameResult'
      )
    );
    expect(result.current.exp).toBeNull();
    expect(result.current.grantedRanks).toEqual([]);
  });
});
