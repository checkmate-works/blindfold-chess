import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ChallengeRankUpdateData } from '../_lib/types';
import { ChallengeRankUpdateCard } from './ChallengeRankUpdateCard';

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: (namespace: string) => {
    const keys: Record<string, Record<string, string>> = {
      'home.feed.rankUpdate': {
        newEntry: 'Entered the leaderboard!',
        improved: 'Improved rank!',
        rank: 'Rank',
        score: 'Score',
      },
      leaderboard: {
        'module.coordinate_quiz': 'Coordinate Quiz',
        'module.square_colors': 'Square Colors',
        'module.legal_moves': 'Legal Moves',
        'setting.coordinate_quiz.white': 'White',
        'setting.coordinate_quiz.bishop': 'Bishop',
        'setting.square_colors.default': 'Default',
        'setting.legal_moves.random': 'Random',
      },
    };
    return (key: string) => keys[namespace]?.[key] ?? key;
  },
}));

vi.mock('@/i18n/routing');

vi.mock('@/app/[locale]/(public)/leaderboard/_lib/types', () => ({
  moduleToSlug: (module: string) => module.replace(/_/g, '-'),
}));

vi.mock('@/app/[locale]/_components/UserAvatar', () => ({
  UserAvatar: ({ displayName }: { displayName: string }) => (
    <span data-testid="user-avatar">{displayName}</span>
  ),
}));

vi.mock('../_actions/rankUpdateLike', () => ({
  toggleRankUpdateLikeAction: vi.fn(),
}));

vi.mock('@/app/[locale]/(public)/topics/_components/LikeButton', () => ({
  LikeButton: ({
    postId,
    initialLikeCount,
    i18nNamespace,
  }: {
    postId: string;
    initialLikeCount: number;
    i18nNamespace: string;
  }) => (
    <button type="button" data-testid="like-button" data-namespace={i18nNamespace}>
      like:{postId}:{initialLikeCount}
    </button>
  ),
}));

vi.mock('@/app/[locale]/(public)/topics/_lib/relative-time', () => ({
  formatRelativeTime: () => '2 hours ago',
}));

vi.mock('@blindfold-chess/icons', async (importOriginal) => ({
  // The real podium rule, so the card's medal-or-number choice is tested.
  isMedalRank: (await importOriginal<typeof import('@blindfold-chess/icons')>()).isMedalRank,
  ChessPieceIcon: ({ type, color, size }: { type: string; color: string; size: number }) => (
    <svg data-testid="chess-piece-icon" data-type={type} data-color={color} data-size={size} />
  ),
  PracticeIcon: ({ name, size }: { name: string; size: number }) => (
    <svg data-testid="practice-icon" data-name={name} data-size={size} />
  ),
  MedalIcon: ({ rank, ...rest }: { rank: number }) => (
    <svg data-testid="medal-icon" data-rank={rank} {...rest} />
  ),
  TrophyIcon: (props: object) => <svg data-testid="trophy-icon" {...props} />,
}));

vi.mock('react-icons/fa', () => ({
  FaQuestion: ({ className }: { className?: string }) => (
    <span data-testid="fa-question" className={className}>
      ?
    </span>
  ),
}));

function createData(overrides: Partial<ChallengeRankUpdateData> = {}): ChallengeRankUpdateData {
  return {
    menuType: 'coordinate_quiz',
    leaderboardKey: 'white',
    score: 25,
    incorrectAnswers: 3,
    timeTaken: 45,
    rank: 5,
    isNewEntry: true,
    actor: {
      username: 'testuser',
      displayName: 'Test User',
      avatarUrl: null,
      country: null,
      flair: null,
      supporterBadgeShape: null,
      supporterBadgeColor: null,
    },
    likeMeta: { likeCount: 0, likedByMe: false },
    ...overrides,
  };
}

const defaultProps = {
  feedItemId: 'feed-1',
  createdAt: '2025-01-15T10:00:00.000Z',
  locale: 'en',
  justNowLabel: 'Just now',
};

describe('ChallengeRankUpdateCard', () => {
  it('likes the feed row, starting from the loaded like count', () => {
    render(
      <ChallengeRankUpdateCard
        data={createData({ likeMeta: { likeCount: 3, likedByMe: true } })}
        {...defaultProps}
      />
    );

    const button = screen.getByTestId('like-button');
    expect(button.textContent).toBe('like:feed-1:3');
    expect(button.dataset.namespace).toBe('home.feed.rankUpdate');
  });

  it('should render the user avatar with display name', () => {
    render(<ChallengeRankUpdateCard data={createData()} {...defaultProps} />);

    expect(screen.getByTestId('user-avatar')).toHaveTextContent('Test User');
  });

  it('should render "Entered the leaderboard!" for new entries', () => {
    render(<ChallengeRankUpdateCard data={createData({ isNewEntry: true })} {...defaultProps} />);

    expect(screen.getByText('Entered the leaderboard!')).toBeInTheDocument();
  });

  it('should render "Improved rank!" for improvements', () => {
    render(<ChallengeRankUpdateCard data={createData({ isNewEntry: false })} {...defaultProps} />);

    expect(screen.getByText('Improved rank!')).toBeInTheDocument();
  });

  it('should render a medal, read as the rank, for podium ranks (1-3)', () => {
    render(<ChallengeRankUpdateCard data={createData({ rank: 1 })} {...defaultProps} />);

    const medal = screen.getByRole('img', { name: 'Rank 1' });
    expect(medal).toHaveAttribute('data-rank', '1');
  });

  it('should render the plain number for ranks 4-10', () => {
    render(<ChallengeRankUpdateCard data={createData({ rank: 7 })} {...defaultProps} />);

    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.queryByTestId('medal-icon')).not.toBeInTheDocument();
  });

  it('should render no rank mark below 10th', () => {
    render(<ChallengeRankUpdateCard data={createData({ rank: 11 })} {...defaultProps} />);

    expect(screen.queryByText('11')).not.toBeInTheDocument();
    expect(screen.queryByTestId('medal-icon')).not.toBeInTheDocument();
  });

  it('should link to the correct leaderboard page', () => {
    render(<ChallengeRankUpdateCard data={createData()} {...defaultProps} />);

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/leaderboard/score/all-time/coordinate-quiz/white');
  });

  it('should render module and setting label with separator', () => {
    render(<ChallengeRankUpdateCard data={createData()} {...defaultProps} />);

    expect(screen.getByText('Coordinate Quiz — White')).toBeInTheDocument();
  });

  it('should render module name only when leaderboardKey is default', () => {
    render(
      <ChallengeRankUpdateCard
        data={createData({ menuType: 'square_colors', leaderboardKey: 'default' })}
        {...defaultProps}
      />
    );

    expect(screen.getByText('Square Colors')).toBeInTheDocument();
    // Should NOT show "— Default" suffix
    expect(screen.queryByText(/Default/)).toBeNull();
  });

  it('should render relative time', () => {
    render(<ChallengeRankUpdateCard data={createData()} {...defaultProps} />);

    expect(screen.getByText('2 hours ago')).toBeInTheDocument();
  });

  it('should use username when displayName is null', () => {
    const data = createData({
      actor: {
        username: 'johndoe',
        displayName: null,
        avatarUrl: null,
        country: null,
        flair: null,
        supporterBadgeShape: null,
        supporterBadgeColor: null,
      },
    });

    render(<ChallengeRankUpdateCard data={data} {...defaultProps} />);

    expect(screen.getByTestId('user-avatar')).toHaveTextContent('johndoe');
  });

  describe('thumbnail with getLeaderboardIcon', () => {
    it('should show ChessPieceIcon for piece key (bishop) with lg size', () => {
      render(
        <ChallengeRankUpdateCard
          data={createData({ menuType: 'coordinate_quiz', leaderboardKey: 'bishop' })}
          {...defaultProps}
        />
      );

      const pieceIcon = screen.getByTestId('chess-piece-icon');
      expect(pieceIcon).toBeInTheDocument();
      expect(pieceIcon).toHaveAttribute('data-type', 'b');
      expect(pieceIcon).toHaveAttribute('data-color', 'w');
      expect(pieceIcon).toHaveAttribute('data-size', '48');
    });

    it('should show FaQuestion icon for random key', () => {
      render(
        <ChallengeRankUpdateCard
          data={createData({ menuType: 'legal_moves', leaderboardKey: 'random' })}
          {...defaultProps}
        />
      );

      const questionIcon = screen.getByTestId('fa-question');
      expect(questionIcon).toBeInTheDocument();
      expect(questionIcon).toHaveClass('w-10', 'h-10');
    });

    it('should show the module icon for default key', () => {
      render(
        <ChallengeRankUpdateCard
          data={createData({ menuType: 'square_colors', leaderboardKey: 'default' })}
          {...defaultProps}
        />
      );

      const practiceIcon = screen.getByTestId('practice-icon');
      expect(practiceIcon).toHaveAttribute('data-name', 'square_colors');
      expect(practiceIcon).toHaveAttribute('data-size', '40');
    });

    it('should always show trophy overlay in all thumbnail variants', () => {
      // Piece key case
      const { unmount: u1 } = render(
        <ChallengeRankUpdateCard
          data={createData({ menuType: 'coordinate_quiz', leaderboardKey: 'bishop' })}
          {...defaultProps}
        />
      );
      expect(screen.getByTestId('trophy-icon')).toBeInTheDocument();
      u1();

      // Random key case
      const { unmount: u2 } = render(
        <ChallengeRankUpdateCard
          data={createData({ menuType: 'legal_moves', leaderboardKey: 'random' })}
          {...defaultProps}
        />
      );
      expect(screen.getByTestId('trophy-icon')).toBeInTheDocument();
      u2();

      // Default key case
      render(
        <ChallengeRankUpdateCard
          data={createData({ menuType: 'square_colors', leaderboardKey: 'default' })}
          {...defaultProps}
        />
      );
      expect(screen.getByTestId('trophy-icon')).toBeInTheDocument();
    });

    it('should render trophy overlay as absolute element inside a relative container', () => {
      const { container } = render(
        <ChallengeRankUpdateCard
          data={createData({ menuType: 'coordinate_quiz', leaderboardKey: 'bishop' })}
          {...defaultProps}
        />
      );

      const relativeContainer = container.querySelector('.relative');
      expect(relativeContainer).not.toBeNull();
      // ActivityCard now also renders a card-wide stretched <Link> with
      // class "absolute inset-0 z-0" to make the whole card clickable.
      // Filter to the trophy overlay specifically by its own positioning
      // (`right-0 bottom-0`).
      const trophyOverlay = container.querySelector('.absolute.right-0.bottom-0');
      expect(trophyOverlay).not.toBeNull();
      expect(trophyOverlay).toHaveAttribute('data-testid', 'trophy-icon');
    });
  });
});
