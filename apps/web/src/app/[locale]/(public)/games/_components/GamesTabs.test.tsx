import { render, screen } from '@testing-library/react';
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
  it("starts a new game from the player's own tab", async () => {
    render(await GamesTabs({ active: 'mine', locale: 'en' }));

    expect(screen.getByRole('link', { name: 'home.gameList.newGame' })).toHaveAttribute(
      'href',
      '/games/new'
    );
    expect(screen.queryByRole('button', { name: 'publish' })).toBeNull();
  });

  it("publishes a finished game from the community's tab, in the new game's place", async () => {
    render(await GamesTabs({ active: 'shared', locale: 'en' }));

    expect(screen.getByRole('button', { name: 'publish' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'home.gameList.newGame' })).toBeNull();
  });
});
