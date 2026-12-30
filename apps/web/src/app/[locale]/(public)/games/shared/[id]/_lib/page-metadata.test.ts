import { createTranslator } from 'next-intl';

import { describe, expect, it, vi } from 'vitest';

import type { GameRecord } from '@/lib/db/schema';

import { buildGameOgDescription } from './page-metadata';

vi.mock('@/lib/db/games-read', () => ({ getGameById: vi.fn() }));
vi.mock('next-intl/server', async () => {
  const { default: messages } = await import('@/messages/en.json');
  return {
    getTranslations: async ({ namespace }: { namespace: 'sharedGames' | 'home.gameList' }) =>
      createTranslator({ locale: 'en', messages, namespace }),
  };
});

const game = {
  engineConfig: { kind: 'maia', rating: 1500 },
  result: 'win',
  playerColor: 'white',
  moveCount: 41,
  setupPlies: null,
} as unknown as GameRecord;

describe('buildGameOgDescription', () => {
  it('counts full moves, a half-played last one as one', async () => {
    expect(await buildGameOgDescription({ locale: 'en', game })).toContain(' 21 moves ');
  });

  it('leaves out the moves set up before the game began', async () => {
    expect(
      await buildGameOgDescription({ locale: 'en', game: { ...game, setupPlies: 10 } })
    ).toContain(' 16 moves ');
  });
});
