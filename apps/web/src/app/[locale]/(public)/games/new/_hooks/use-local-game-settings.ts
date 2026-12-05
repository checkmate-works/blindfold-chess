'use client';

import { useState } from 'react';

import { parseGamePrefsUrlParam } from '@/lib/games/per-game-preferences';

import type { PerGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

/**
 * The per-game settings a new-game form starts the game with, seeded from the
 * user's global preferences.
 *
 * @param gamePrefsParam The form's `gamePrefs` URL param, if any: "Play again"
 *   on a finished game passes that game's settings, which then replace the
 *   global defaults (a field the param lacks still comes from them). Read on
 *   the first render only, like the rest of the form's URL prefill.
 */
export function useLocalGameSettings(gamePrefsParam: string | null = null) {
  const { preferences } = useGamePreferences();
  const [localSettings, setLocalSettings] = useState<PerGamePreferences>(() => {
    const fromGlobal: PerGamePreferences = {
      boardVisibility: preferences.boardVisibility,
      highlightLastMove: preferences.highlightLastMove,
      showPieceDestinations: preferences.showPieceDestinations,
      showOwnPieces: preferences.showOwnPieces,
      showOpponentPieces: preferences.showOpponentPieces,
      pieceShapeMode: preferences.pieceShapeMode,
      pieceColors: preferences.pieceColors,
      pawnHideMode: preferences.pawnHideMode,
      // Snapshot the user's global moveInputMode default at
      // game start. Mid-game switches via the MoveInputPanel toggle accumulate
      // in the change log instead of mutating the global preference.
      moveInputMode: preferences.moveInputMode,
      aiReplyDuration: preferences.aiReplyDuration,
    };
    return parseGamePrefsUrlParam(gamePrefsParam, fromGlobal) ?? fromGlobal;
  });

  const handleSettingsChange = (updates: Partial<PerGamePreferences>) => {
    setLocalSettings((prev) => ({ ...prev, ...updates }));
  };

  return { localSettings, handleSettingsChange };
}
