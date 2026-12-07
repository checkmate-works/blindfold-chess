import { DEFAULT_GAME_PREFERENCES } from '@blindfold-chess/features/game-preferences';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useLocalGameSettings } from './use-local-game-settings';

const GLOBAL = {
  ...DEFAULT_GAME_PREFERENCES,
  boardVisibility: 'peek' as const,
  moveInputMode: 'button' as const,
};

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext', () => ({
  useGamePreferences: () => ({ preferences: GLOBAL }),
}));

describe('useLocalGameSettings', () => {
  it("starts from the user's global preferences", () => {
    const { result } = renderHook(() => useLocalGameSettings());

    expect(result.current.localSettings.boardVisibility).toBe('peek');
    expect(result.current.localSettings.moveInputMode).toBe('button');
  });

  it("takes a finished game's settings from the gamePrefs param", () => {
    const { result } = renderHook(() =>
      useLocalGameSettings(JSON.stringify({ boardVisibility: 'never', pawnHideMode: 'all' }))
    );

    expect(result.current.localSettings.boardVisibility).toBe('never');
    expect(result.current.localSettings.pawnHideMode).toBe('all');
    // A field the param lacks still comes from the global preferences.
    expect(result.current.localSettings.moveInputMode).toBe('button');
  });

  it('ignores a malformed param', () => {
    const { result } = renderHook(() => useLocalGameSettings('{oops'));

    expect(result.current.localSettings.boardVisibility).toBe('peek');
  });
});
