import type { ReactNode } from 'react';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getDailyPuzzle } from '@/lib/positions/queries';

import { DailyPuzzleCard } from './DailyPuzzleCard';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock('@/lib/positions/queries', () => ({ getDailyPuzzle: vi.fn() }));
vi.mock('@/lib/positions/ui/ThemedBoardThumbnail', () => ({
  ThemedBoardThumbnail: () => <div data-testid="board" />,
}));
vi.mock('@/i18n/routing', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

type DailyPuzzle = Awaited<ReturnType<typeof getDailyPuzzle>>;

async function renderCompact(side: 'w' | 'b' | null) {
  // The query's inferred type leaves out the `null` of an empty pool.
  const puzzle = side && {
    id: 'p1',
    title: 'Mate in two',
    fen: `8/8/8/8/8/8/8/K1k5 ${side} - - 0 1`,
  };
  vi.mocked(getDailyPuzzle).mockResolvedValue(puzzle as DailyPuzzle);
  return render(<>{await DailyPuzzleCard({ locale: 'en', variant: 'compact' })}</>);
}

describe('DailyPuzzleCard (compact)', () => {
  afterEach(cleanup);

  it('names the puzzle and leads to its page', async () => {
    await renderCompact('w');
    expect(screen.getByText('dashboard.dailyPuzzleTitle')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Mate in two' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'detail.startSolving' });
    expect(link.getAttribute('href')).toBe('/practice/puzzle/p1');
  });

  it.each([
    ['w', 'list.whiteToMove'],
    ['b', 'list.blackToMove'],
  ] as const)('says which side moves (%s)', async (side, label) => {
    await renderCompact(side);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it('draws nothing without a daily puzzle', async () => {
    const { container } = await renderCompact(null);
    expect(container.childElementCount).toBe(0);
  });
});
