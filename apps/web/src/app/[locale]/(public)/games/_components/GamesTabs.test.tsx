import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GamesTabs } from './GamesTabs';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace: string }) => {
    return (key: string) => `${namespace}.${key}`;
  },
}));

vi.mock('@/i18n/routing');

describe('GamesTabs', () => {
  it.each(['mine', 'shared'] as const)(
    'starts a new game from the "+" on the %s tab, whichever list is shown',
    async (active) => {
      render(await GamesTabs({ active, locale: 'en' }));

      expect(screen.getByRole('link', { name: 'home.gameList.newGame' })).toHaveAttribute(
        'href',
        '/games/new'
      );
    }
  );
});
