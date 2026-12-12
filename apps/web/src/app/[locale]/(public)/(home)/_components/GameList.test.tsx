import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { createMockGames } from '@/lib/games/__test-support__/game-fixture';

import { GameList } from './GameList';

vi.mock('./GameListItem', () => ({
  GameListItem: ({ game }: { game: { id: string } }) => <li data-testid="game-row">{game.id}</li>,
}));

describe('GameList', () => {
  it('renders every game as a list item of one <ul>', () => {
    render(<GameList games={createMockGames(6)} locale="en" onDeleteGame={vi.fn()} />);

    const rows = screen.getByRole('list').children;
    expect(rows).toHaveLength(6);
    expect(screen.getAllByTestId('game-row')).toHaveLength(6);
  });
});
