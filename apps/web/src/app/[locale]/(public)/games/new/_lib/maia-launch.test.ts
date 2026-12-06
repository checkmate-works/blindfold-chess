import { describe, expect, it } from 'vitest';

import { DEFAULT_ENGINE } from '@/lib/engines';
import { MAIA_UNLOCK_LEVEL } from '@/lib/users/maia-unlock-level';

import { deriveMaiaCardMode, initialEngineKind, initialEngineSelection } from './maia-launch';

describe('deriveMaiaCardMode', () => {
  it('is unlocked from the unlock level', () => {
    expect(deriveMaiaCardMode({ level: MAIA_UNLOCK_LEVEL })).toBe('unlocked');
  });

  it('is locked below the unlock level', () => {
    expect(deriveMaiaCardMode({ level: MAIA_UNLOCK_LEVEL - 1 })).toBe('locked');
    expect(deriveMaiaCardMode({ level: 0 })).toBe('locked');
  });
});

describe('initialEngineKind', () => {
  it('honours ?engine=maia when the card is unlocked', () => {
    expect(initialEngineKind('maia', 'unlocked')).toBe('maia');
  });

  it('falls back to the default engine when the Maia card is locked', () => {
    expect(initialEngineKind('maia', 'locked')).toBe(DEFAULT_ENGINE);
  });

  it('falls back to the default engine without the param', () => {
    expect(initialEngineKind(null, 'unlocked')).toBe(DEFAULT_ENGINE);
    expect(initialEngineKind('stockfish', 'unlocked')).toBe(DEFAULT_ENGINE);
  });
});

describe('initialEngineSelection', () => {
  it("preselects a Stockfish game's level", () => {
    expect(initialEngineSelection(new URLSearchParams('skillLevel=12'), 'unlocked')).toEqual({
      initialEngine: 'stockfish',
      initialSkillLevel: 12,
    });
  });

  it("preselects a Maia game's rating", () => {
    expect(initialEngineSelection(new URLSearchParams('engine=maia&elo=1400'), 'unlocked')).toEqual(
      { initialEngine: 'maia', initialMaiaRating: 1400 }
    );
  });

  it('keeps the rating but not the engine when the Maia card is locked', () => {
    expect(initialEngineSelection(new URLSearchParams('engine=maia&elo=1400'), 'locked')).toEqual({
      initialEngine: DEFAULT_ENGINE,
      initialMaiaRating: 1400,
    });
  });

  it('starts from the defaults without params', () => {
    expect(initialEngineSelection(new URLSearchParams(), 'unlocked')).toEqual({
      initialEngine: DEFAULT_ENGINE,
      initialSkillLevel: 5,
    });
  });
});
