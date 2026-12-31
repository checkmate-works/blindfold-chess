import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GamesTabs } from './GamesTabs';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace: string }) => {
    return (key: string) => `${namespace}.${key}`;
  },
}));

vi.mock('@/i18n/routing');
vi.mock('../shared/_components/PublishExistingGameButton', () => ({
  PublishExistingGameButton: () => <button>publish</button>,
}));

describe('GamesTabs', () => {
  it("offers the ways to start a new game from the player's own tab", async () => {
    render(await GamesTabs({ active: 'mine', locale: 'en' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'home.gameList.newGame' }));

    const dialog = screen.getByRole('dialog', { name: 'home.gameList.newGame' });
    expect(
      within(dialog)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual([
      '/en/games/new/standard',
      '/en/games/new/position',
      '/en/games/new/opening',
      '/en/games/new/pgn',
    ]);
    expect(screen.queryByRole('button', { name: 'publish' })).toBeNull();
  });

  it("publishes a finished game from the community's tab, in the new game's place", async () => {
    render(await GamesTabs({ active: 'shared', locale: 'en' }));

    expect(screen.getByRole('button', { name: 'publish' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'home.gameList.newGame' })).toBeNull();
  });
});
