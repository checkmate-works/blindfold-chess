import { STARTING_FEN } from '@blindfold-chess/features/chess-core/fen';
import { describe, expect, it } from 'vitest';

import { DEFAULT_PER_GAME_PREFERENCES } from '@/lib/games/per-game-preferences';

import { buildPlayAgainPath } from './build-play-again-path';

const SETTINGS = { ...DEFAULT_PER_GAME_PREFERENCES, boardVisibility: 'never' as const };
const CUSTOM_FEN = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1';

function parse(path: string) {
  const url = new URL(path, 'https://example.test');
  return { pathname: url.pathname, params: url.searchParams };
}

describe('buildPlayAgainPath', () => {
  it('opens the standard setup with the side, level and settings of a normal game', () => {
    const { pathname, params } = parse(
      buildPlayAgainPath({
        locale: 'ja',
        playerSide: 'black',
        engineConfig: { kind: 'stockfish', skillLevel: 12 },
        playSettings: SETTINGS,
        startingFen: undefined,
        setupMoves: [],
      })
    );

    expect(pathname).toBe('/ja/games/new/standard');
    expect(params.get('color')).toBe('black');
    expect(params.get('skillLevel')).toBe('12');
    expect(JSON.parse(params.get('gamePrefs') ?? '')).toEqual(SETTINGS);
  });

  it('carries a Maia opponent and its rating', () => {
    const { params } = parse(
      buildPlayAgainPath({
        locale: 'en',
        playerSide: 'white',
        engineConfig: { kind: 'maia', rating: 1400 },
        playSettings: SETTINGS,
        startingFen: STARTING_FEN,
        setupMoves: [],
      })
    );

    expect(params.get('engine')).toBe('maia');
    expect(params.get('elo')).toBe('1400');
  });

  it('treats the standard starting FEN as a normal start', () => {
    const { pathname } = parse(
      buildPlayAgainPath({
        locale: 'en',
        playerSide: 'white',
        engineConfig: { kind: 'stockfish', skillLevel: 5 },
        playSettings: SETTINGS,
        startingFen: STARTING_FEN,
        setupMoves: [],
      })
    );

    expect(pathname).toBe('/en/games/new/standard');
  });

  it('reopens the PGN setup on the same line for a game that began from one', () => {
    const { pathname, params } = parse(
      buildPlayAgainPath({
        locale: 'en',
        playerSide: 'white',
        engineConfig: { kind: 'stockfish', skillLevel: 5 },
        playSettings: SETTINGS,
        startingFen: undefined,
        setupMoves: ['e4', 'e5', 'Nf3'],
      })
    );

    expect(pathname).toBe('/en/games/new/pgn');
    expect(JSON.parse(params.get('moves') ?? '')).toEqual(['e4', 'e5', 'Nf3']);
    expect(params.get('color')).toBe('white');
    expect(params.has('fen')).toBe(false);
  });

  it("keeps a line's custom starting position", () => {
    const { pathname, params } = parse(
      buildPlayAgainPath({
        locale: 'en',
        playerSide: 'black',
        engineConfig: { kind: 'stockfish', skillLevel: 5 },
        playSettings: SETTINGS,
        startingFen: CUSTOM_FEN,
        setupMoves: ['Kd7'],
      })
    );

    expect(pathname).toBe('/en/games/new/pgn');
    expect(params.get('fen')).toBe(CUSTOM_FEN);
  });

  it('reopens the position editor for a game from a custom position', () => {
    const { pathname, params } = parse(
      buildPlayAgainPath({
        locale: 'en',
        playerSide: 'black',
        engineConfig: { kind: 'stockfish', skillLevel: 7 },
        playSettings: SETTINGS,
        startingFen: CUSTOM_FEN,
        setupMoves: [],
      })
    );

    expect(pathname).toBe('/en/games/new/position');
    expect(params.get('fen')).toBe(CUSTOM_FEN);
    expect(params.get('skillLevel')).toBe('7');
    // The position form takes the side from the position's side to move.
    expect(params.has('color')).toBe(false);
  });

  it('leaves the settings to the form for a game saved without them', () => {
    const { params } = parse(
      buildPlayAgainPath({
        locale: 'en',
        playerSide: 'white',
        engineConfig: { kind: 'stockfish', skillLevel: 5 },
        playSettings: undefined,
        startingFen: undefined,
        setupMoves: [],
      })
    );

    expect(params.has('gamePrefs')).toBe(false);
  });
});
