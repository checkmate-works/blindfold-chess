import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EngineConfig } from '@/lib/engines';
import type { FinishedGameEvidence } from '@/lib/games/guest-promotion';
import type { GamePlaySettings } from '@/lib/games/saved-game-types';
import { captureError } from '@/lib/sentry/capture-error';

import { useAiGameExpGrant } from './use-ai-game-exp-grant';

const mockSaveGameResult = vi.fn();
vi.mock('../result/_actions/save-game-result', () => ({
  saveGameResult: (...args: unknown[]) => mockSaveGameResult(...args),
}));

vi.mock('@/lib/sentry/capture-error');

vi.mock('@blindfold-chess/features/game-record', async (orig) => ({
  ...(await (orig as () => Promise<Record<string, unknown>>)()),
  computeGameStats: () => ({ totalMoves: 20, aidedMoves: 0 }),
}));

const HIDDEN_BOARD: GamePlaySettings = {
  boardVisibility: 'never',
  showOwnPieces: true,
  showOpponentPieces: true,
  pieceShapeMode: 'normal',
  pieceColors: 'normal',
  pawnHideMode: 'none',
};

const WIN: FinishedGameEvidence = {
  result: 'win',
  playSettings: HIDDEN_BOARD,
  changeLog: null,
  operationLogs: [],
  operationTotals: { peeks: 1, movePeeks: 0, undos: 0, invalidMoves: 0 },
  moveCount: 40,
  startingFen: undefined,
  setupPlies: undefined,
};

const ENGINE = { kind: 'stockfish', skillLevel: 5 } as EngineConfig;

function renderGrant(evidence: FinishedGameEvidence = WIN) {
  return renderHook(() =>
    useAiGameExpGrant({
      isFinishedView: false,
      isFinished: true,
      gameId: 'g1',
      isAuthenticated: true,
      evidence,
      engineConfig: ENGINE,
    })
  );
}

describe('useAiGameExpGrant', () => {
  beforeEach(() => {
    mockSaveGameResult.mockReset();
    vi.mocked(captureError).mockReset();
  });

  it('grants once for a finished game', async () => {
    mockSaveGameResult.mockResolvedValue({ success: true });

    renderGrant();

    await waitFor(() => expect(mockSaveGameResult).toHaveBeenCalledTimes(1));
    expect(vi.mocked(captureError)).not.toHaveBeenCalled();
  });

  it("sends a win's rank evidence with the report", async () => {
    mockSaveGameResult.mockResolvedValue({ success: true });

    renderGrant();

    await waitFor(() => expect(mockSaveGameResult).toHaveBeenCalledTimes(1));
    expect(mockSaveGameResult.mock.calls[0][0].rankEvidence).toEqual({
      moveCount: 40,
      playSettings: HIDDEN_BOARD,
      playSettingsLog: null,
      operationTotals: { peeks: 1, movePeeks: 0, undos: 0, invalidMoves: 0 },
      startingFen: null,
      setupPlies: null,
    });
  });

  it('sends no rank evidence for a game that was not won', async () => {
    mockSaveGameResult.mockResolvedValue({ success: true });

    renderGrant({ ...WIN, result: 'loss' });

    await waitFor(() => expect(mockSaveGameResult).toHaveBeenCalledTimes(1));
    expect(mockSaveGameResult.mock.calls[0][0]).not.toHaveProperty('rankEvidence');
  });

  it('returns the ranks the report granted', async () => {
    const granted = [{ slug: '1dan', level: 7, color: 'black' }];
    mockSaveGameResult.mockResolvedValue({ success: true, grantedRanks: granted });

    const { result } = renderGrant();

    await waitFor(() => expect(result.current.grantedRanks).toEqual(granted));
  });

  it('returns the Exp the report granted', async () => {
    const exp = { earnedExp: 42, totalExp: 1042, level: 6, levelUp: true, progressPercent: 10 };
    mockSaveGameResult.mockResolvedValue({ success: true, exp, grantedRanks: [] });

    const { result } = renderGrant();

    await waitFor(() => expect(result.current.expInfo).toEqual(exp));
    expect(result.current.grantedRanks).toEqual([]);
  });

  it('shows no Exp when the report is refused', async () => {
    mockSaveGameResult.mockResolvedValue({ success: false, error: 'signInRequired' });

    const { result } = renderGrant();

    await waitFor(() => expect(mockSaveGameResult).toHaveBeenCalledTimes(1));
    expect(result.current.expInfo).toBeNull();
  });

  it('does not report for a signed-out player', () => {
    renderHook(() =>
      useAiGameExpGrant({
        isFinishedView: false,
        isFinished: true,
        gameId: 'g1',
        isAuthenticated: false,
        evidence: WIN,
        engineConfig: ENGINE,
      })
    );

    expect(mockSaveGameResult).not.toHaveBeenCalled();
  });

  it('reports a failed grant instead of dropping it silently', async () => {
    const error = new Error('network down');
    mockSaveGameResult.mockRejectedValue(error);

    const { result } = renderGrant();

    await waitFor(() =>
      expect(vi.mocked(captureError)).toHaveBeenCalledWith(
        error,
        '[useAiGameExpGrant] saveGameResult'
      )
    );
    expect(result.current).toEqual({ grantedRanks: [], expInfo: null });
  });
});
