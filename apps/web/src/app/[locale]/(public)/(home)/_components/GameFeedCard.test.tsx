import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { GameFeedData } from '../_lib/types';
import { GameFeedCard } from './GameFeedCard';

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext', () => ({
  useGamePreferences: () => ({ preferences: { boardTheme: 'chesscom' } }),
}));
vi.mock('@/lib/positions/ui/BoardThumbnail', () => ({
  BoardThumbnail: ({ fen, flipped }: { fen: string; flipped?: boolean }) => (
    <div data-testid="board-thumbnail" data-fen={fen} data-flipped={String(flipped)} />
  ),
}));
vi.mock('@/i18n/use-safe-translations');
vi.mock('@/i18n/routing');
vi.mock('@/app/[locale]/(public)/topics/_components/PostFooter', () => ({
  PostFooter: () => null,
}));
vi.mock('@/app/[locale]/_components/CardAuthorAvatar', () => ({ CardAuthorAvatar: () => null }));
vi.mock('@/app/[locale]/(public)/games/shared/[id]/_actions/game-like', () => ({
  toggleGameLikeAction: vi.fn(),
}));

const FINAL_FEN = '8/8/8/8/8/8/8/K6k w - - 0 40';

function renderCard(overrides: Partial<GameFeedData> = {}) {
  const data: GameFeedData = {
    id: 'game-1',
    title: 'Queen sac',
    finalFen: FINAL_FEN,
    playerColor: 'white',
    result: 'win',
    createdAt: '2025-01-15T10:00:00.000Z',
    author: null,
    likeMeta: { likeCount: 0, likedByMe: false },
    replyMeta: { replyCount: 0, latestReplyAt: null, repliers: [], uniqueReplierCount: 0 },
    aiReviewed: false,
    ...overrides,
  };
  render(<GameFeedCard data={data} locale="en" justNowLabel="Just now" />);
}

describe('GameFeedCard', () => {
  it.each([
    ['white', 'false'],
    ['black', 'true'],
  ] as const)('shows the final position from the side of the %s player', (playerColor, flipped) => {
    renderCard({ playerColor });
    // Whose turn it is in the final position does not turn the board.
    expect(screen.getByTestId('board-thumbnail').dataset).toMatchObject({
      fen: FINAL_FEN,
      flipped,
    });
  });

  it('shows no board for a game that cannot be replayed to its end', () => {
    renderCard({ finalFen: null });
    expect(screen.queryByTestId('board-thumbnail')).toBeNull();
    expect(screen.getByText('Queen sac')).toBeInTheDocument();
  });
});
