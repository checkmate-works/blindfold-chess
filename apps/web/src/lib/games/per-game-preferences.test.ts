import { DEFAULT_GAME_PREFERENCES } from '@blindfold-chess/features/game-preferences';
import { describe, expect, it } from 'vitest';

import type {
  GamePreferences,
  PerGamePreferences,
} from '@/app/[locale]/_contexts/GamePreferencesContext';

import {
  DEFAULT_PER_GAME_PREFERENCES,
  mergePerGamePreferences,
  normalisePerGamePreferences,
  parseGamePrefsUrlParam,
} from './per-game-preferences';

describe('normalisePerGamePreferences', () => {
  describe('null / undefined / non-object input', () => {
    it('returns undefined for undefined', () => {
      expect(normalisePerGamePreferences(undefined)).toBeUndefined();
    });

    it('returns undefined for null', () => {
      expect(normalisePerGamePreferences(null)).toBeUndefined();
    });

    it('returns a copy of defaults for a non-object value', () => {
      expect(normalisePerGamePreferences('not-an-object')).toEqual(DEFAULT_PER_GAME_PREFERENCES);
      expect(normalisePerGamePreferences(42)).toEqual(DEFAULT_PER_GAME_PREFERENCES);
    });
  });

  describe('legacy showBoardButtonInGame migration', () => {
    it('maps showBoardButtonInGame: true to boardVisibility: "peek"', () => {
      const result = normalisePerGamePreferences({ showBoardButtonInGame: true });
      expect(result?.boardVisibility).toBe('peek');
    });

    it('maps showBoardButtonInGame: false to boardVisibility: "never"', () => {
      const result = normalisePerGamePreferences({ showBoardButtonInGame: false });
      expect(result?.boardVisibility).toBe('never');
    });

    it('does not preserve the legacy showBoardButtonInGame key in the returned object', () => {
      const result = normalisePerGamePreferences({ showBoardButtonInGame: true });
      expect(result).toBeDefined();
      expect(Object.keys(result!)).not.toContain('showBoardButtonInGame');
    });

    it('prefers a valid boardVisibility over the legacy boolean when both are present', () => {
      const result = normalisePerGamePreferences({
        boardVisibility: 'always',
        showBoardButtonInGame: false,
      });
      expect(result?.boardVisibility).toBe('always');
    });
  });

  describe('boardVisibility', () => {
    it('keeps valid existing boardVisibility', () => {
      for (const v of ['always', 'peek', 'never'] as const) {
        expect(normalisePerGamePreferences({ boardVisibility: v })?.boardVisibility).toBe(v);
      }
    });

    it('defaults missing boardVisibility to "peek"', () => {
      const result = normalisePerGamePreferences({});
      expect(result?.boardVisibility).toBe('peek');
    });

    it('defaults invalid boardVisibility to "peek"', () => {
      const result = normalisePerGamePreferences({ boardVisibility: 'sometimes' });
      expect(result?.boardVisibility).toBe('peek');
    });
  });

  describe('moveInputMode defaults', () => {
    it('defaults missing moveInputMode to "text"', () => {
      const result = normalisePerGamePreferences({});
      expect(result?.moveInputMode).toBe('text');
    });

    it('defaults invalid moveInputMode to "text"', () => {
      const result = normalisePerGamePreferences({ moveInputMode: 'voice' });
      expect(result?.moveInputMode).toBe('text');
    });

    it('keeps a valid moveInputMode value', () => {
      expect(normalisePerGamePreferences({ moveInputMode: 'button' })).toMatchObject({
        moveInputMode: 'button',
      });
    });
  });

  describe('enum validation for pieceShapeMode / pieceColors', () => {
    it('keeps valid pieceShapeMode values', () => {
      for (const v of ['normal', 'circles-all', 'circles-own', 'circles-opponent'] as const) {
        expect(normalisePerGamePreferences({ pieceShapeMode: v })?.pieceShapeMode).toBe(v);
      }
    });

    it('rejects invalid pieceShapeMode and falls back to default', () => {
      expect(normalisePerGamePreferences({ pieceShapeMode: 'squares' })?.pieceShapeMode).toBe(
        'normal'
      );
    });

    it('keeps valid pieceColors values', () => {
      for (const v of ['normal', 'white-only', 'black-only'] as const) {
        expect(normalisePerGamePreferences({ pieceColors: v })?.pieceColors).toBe(v);
      }
    });

    it('rejects invalid pieceColors and falls back to default', () => {
      expect(normalisePerGamePreferences({ pieceColors: 'rainbow' })?.pieceColors).toBe('normal');
    });
  });

  describe('boolean validation', () => {
    it('keeps valid boolean values', () => {
      const result = normalisePerGamePreferences({
        highlightLastMove: false,
        showOwnPieces: false,
        showOpponentPieces: false,
      });
      expect(result).toMatchObject({
        highlightLastMove: false,
        showOwnPieces: false,
        showOpponentPieces: false,
      });
    });

    it('rejects non-boolean values and falls back to default', () => {
      const result = normalisePerGamePreferences({
        highlightLastMove: 'yes',
        showOwnPieces: 1,
        showOpponentPieces: null,
      });
      expect(result).toMatchObject({
        highlightLastMove: true,
        showOwnPieces: true,
        showOpponentPieces: true,
      });
    });
  });

  describe('completeness', () => {
    it('returns an object containing every PerGamePreferences key, given an empty object', () => {
      const result = normalisePerGamePreferences({});
      const expectedKeys: ReadonlyArray<keyof PerGamePreferences> = [
        'boardVisibility',
        'highlightLastMove',
        'showPieceDestinations',
        'showOwnPieces',
        'showOpponentPieces',
        'pieceShapeMode',
        'pieceColors',
        'pawnHideMode',
        'moveInputMode',
        'aiReplyDuration',
      ];
      for (const k of expectedKeys) {
        expect(result).toHaveProperty(k);
      }
    });

    it('does not include any extra unknown keys on the returned object', () => {
      const result = normalisePerGamePreferences({
        bogus: 'value',
        showBoardButtonInGame: true,
      });
      expect(Object.keys(result!).sort()).toEqual(
        [
          'aiReplyDuration',
          'boardVisibility',
          'highlightLastMove',
          'moveInputMode',
          'pawnHideMode',
          'pieceColors',
          'pieceShapeMode',
          'showOpponentPieces',
          'showOwnPieces',
          'showPieceDestinations',
        ].sort()
      );
    });
  });

  describe('custom defaults', () => {
    it('uses caller-provided defaults to fill missing fields', () => {
      const customDefaults: PerGamePreferences = {
        boardVisibility: 'always',
        highlightLastMove: false,
        showPieceDestinations: false,
        showOwnPieces: false,
        showOpponentPieces: false,
        pieceShapeMode: 'circles-all',
        pieceColors: 'white-only',
        pawnHideMode: 'all',
        moveInputMode: 'button',
        aiReplyDuration: 10000,
      };
      const result = normalisePerGamePreferences({}, customDefaults);
      expect(result).toEqual(customDefaults);
    });
  });
});

describe('parseGamePrefsUrlParam', () => {
  it('reads a JSON param through the normaliser', () => {
    const prefs = { ...DEFAULT_PER_GAME_PREFERENCES, boardVisibility: 'never' as const };
    expect(parseGamePrefsUrlParam(JSON.stringify(prefs))).toEqual(prefs);
  });

  it('fills missing fields from the given defaults', () => {
    const defaults = { ...DEFAULT_PER_GAME_PREFERENCES, moveInputMode: 'button' as const };
    expect(parseGamePrefsUrlParam('{"boardVisibility":"always"}', defaults)).toEqual({
      ...defaults,
      boardVisibility: 'always',
    });
  });

  it('returns undefined for an absent or malformed param', () => {
    expect(parseGamePrefsUrlParam(null)).toBeUndefined();
    expect(parseGamePrefsUrlParam('')).toBeUndefined();
    expect(parseGamePrefsUrlParam('{not json')).toBeUndefined();
  });
});

describe('mergePerGamePreferences', () => {
  const global: GamePreferences = {
    ...DEFAULT_GAME_PREFERENCES,
    boardVisibility: 'always',
    pawnHideMode: 'own',
    moveInputMode: 'text',
    aiReplyDuration: 5000,
  };

  it('is the global preferences without a snapshot', () => {
    expect(mergePerGamePreferences(global, undefined)).toBe(global);
  });

  it('takes every per-game field from the snapshot and the rest from the global ones', () => {
    const perGame: PerGamePreferences = {
      boardVisibility: 'never',
      highlightLastMove: false,
      showPieceDestinations: false,
      showOwnPieces: false,
      showOpponentPieces: false,
      pieceShapeMode: 'circles-all',
      pieceColors: 'white-only',
      pawnHideMode: 'none',
      moveInputMode: 'button',
      aiReplyDuration: 10000,
    };

    expect(mergePerGamePreferences(global, perGame)).toEqual({ ...global, ...perGame });
  });

  it('falls back to the global value for the fields an old record lacks', () => {
    const {
      boardVisibility: _boardVisibility,
      showPieceDestinations: _showPieceDestinations,
      pawnHideMode: _pawnHideMode,
      moveInputMode: _moveInputMode,
      aiReplyDuration: _aiReplyDuration,
      ...old
    } = DEFAULT_PER_GAME_PREFERENCES;

    expect(mergePerGamePreferences(global, old as PerGamePreferences)).toMatchObject({
      boardVisibility: 'always',
      showPieceDestinations: global.showPieceDestinations,
      pawnHideMode: 'own',
      moveInputMode: 'text',
      aiReplyDuration: 5000,
    });
  });
});
