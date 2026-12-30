import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Game } from '@/lib/games/saved-game-types';

import { PublishExistingGameButton } from './PublishExistingGameButton';

const mockLoadAllSorted = vi.fn();

vi.mock('@/i18n/use-safe-translations');
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/games/local-storage-repository', () => ({
  LocalStorageGameRepository: class {
    loadAllSorted = mockLoadAllSorted;
  },
}));
vi.mock('@/app/[locale]/_components/GameListItemBase', () => ({
  GameListItemBase: ({ game }: { game: Game }) => <span>game {game.id}</span>,
}));

function finished(id: string, over: Partial<Game> = {}): Game {
  return { id, status: 'loss', moves: ['e4', 'e5', 'Nf3'], ...over } as Game;
}

describe('PublishExistingGameButton', () => {
  it('offers the finished games in which a move was played', async () => {
    mockLoadAllSorted.mockResolvedValue([
      finished('played'),
      finished('played-after-an-opening', { setupPlies: 2 }),
      // Resigned at once: the only moves are the opening's, or there is none.
      finished('opening-only', { setupPlies: 3 }),
      finished('empty', { moves: [] }),
      finished('unfinished', { status: 'in_progress' }),
    ]);

    render(<PublishExistingGameButton locale="en" />);
    fireEvent.click(screen.getByRole('button'));

    expect(await screen.findByText('game played')).toBeInTheDocument();
    expect(screen.getAllByText(/^game /).map((row) => row.textContent)).toEqual([
      'game played',
      'game played-after-an-opening',
    ]);
  });
});
