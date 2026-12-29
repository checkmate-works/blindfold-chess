import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import RecallSessionPage from './page';

const { session } = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock('../_components/RecallSessionClient', () => ({
  RecallSessionClient: (props: unknown) => {
    session(props);
    return null;
  },
}));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

async function open(search: Record<string, string>) {
  render(
    await RecallSessionPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve(search),
    })
  );
  return session.mock.lastCall?.[0];
}

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('RecallSessionPage', () => {
  beforeEach(() => session.mockReset());

  it('recalls the moves a link lists, whatever its PGN says', async () => {
    expect(await open({ moves: '["d4","d5"]', pgn: '1. e4', fen: '' })).toMatchObject({
      moves: ['d4', 'd5'],
    });
  });

  it('reads the PGN of a link without moves, with the position it starts from', async () => {
    const pgn = `[SetUp "1"]\n[FEN "${AFTER_E4}"]\n\n1... e5 {solid} 2. Nf3 *`;
    expect(await open({ pgn })).toMatchObject({ moves: ['e5', 'Nf3'], startingFen: AFTER_E4 });
  });

  it.each([{}, { moves: '[]', pgn: '' }, { pgn: 'not a game' }])(
    'goes back to the setup page when %j leaves nothing to recall',
    async (search) => {
      await expect(open(search as Record<string, string>)).rejects.toThrow(
        'redirect /en/practice/recall'
      );
    }
  );
});
