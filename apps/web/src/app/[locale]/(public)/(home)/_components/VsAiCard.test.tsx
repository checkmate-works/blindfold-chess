import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockGame } from '@/lib/games/__test-support__/game-fixture';

import { VsAiCard } from './VsAiCard';

// --- Mocks ---

const mockUseGameList = vi.fn();

vi.mock('../_hooks/use-game-list', () => ({
  useGameList: (...args: unknown[]) => mockUseGameList(...args),
}));

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/i18n/routing');

vi.mock('@blindfold-chess/icons', () => ({
  ChessPieceIcon: ({ type, color, size }: { type: string; color: string; size: number }) => (
    <span data-testid="chess-piece-icon" data-type={type} data-color={color} data-size={size} />
  ),
}));

vi.mock('@/app/[locale]/_components/ColorIcon', () => ({
  ColorIcon: ({ color }: { color: string }) => <span data-testid="color-icon">{color}</span>,
}));

// --- Helpers ---

// --- Tests ---

describe('VsAiCard', () => {
  describe('loading state', () => {
    it('should show skeleton placeholder while loading', () => {
      mockUseGameList.mockReturnValue({
        games: [],
        isLoading: true,
      });

      const { container } = render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const skeleton = container.querySelector('.animate-pulse');
      expect(skeleton).toBeInTheDocument();
      expect(screen.queryAllByRole('link')).toHaveLength(0);
    });
  });

  describe('no games state', () => {
    beforeEach(() => {
      mockUseGameList.mockReturnValue({
        games: [],
        isLoading: false,
      });
    });

    it('should render start CTA', () => {
      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.getByText('title')).toBeInTheDocument();
      expect(screen.getByText('startGame')).toBeInTheDocument();
    });

    it('opens the ways to start a game from the start CTA, and closes on Escape', () => {
      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.queryByRole('dialog')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'startGame' }));
      const dialog = screen.getByRole('dialog', { name: 'newGame' });
      expect(within(dialog).getByText('game starts')).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('should not show resume or new game buttons', () => {
      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.queryByText('resume')).not.toBeInTheDocument();
      expect(screen.queryByText('newGame')).not.toBeInTheDocument();
    });

    it('should show the "all games" link pointing to /games', () => {
      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const allGamesLink = screen.getByText('allGames').closest('a');
      expect(allGamesLink).toHaveAttribute('href', '/games');
    });

    it('should not show "Recent" label when no games', () => {
      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.queryByText('recent')).not.toBeInTheDocument();
    });
  });

  describe('has in-progress games state', () => {
    it('should render resume CTA with game info', () => {
      const game = createMockGame({
        id: 'game-1',
        playerColor: 'white',
        engineConfig: { kind: 'stockfish', skillLevel: 5 },
        moves: ['e4', 'e5', 'Nf3'],
        status: 'in_progress',
      });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.getByText('title')).toBeInTheDocument();
      expect(screen.getByText('resume')).toBeInTheDocument();
      // Skill level: level 5
      expect(screen.getByText('level 5')).toBeInTheDocument();
      // Move count
      expect(screen.getByText('3 moves')).toBeInTheDocument();
      // Color icon
      expect(screen.getByTestId('color-icon')).toHaveTextContent('white');
    });

    it('should show "Recent" label when in-progress game exists', () => {
      const game = createMockGame({ id: 'game-1', status: 'in_progress' });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.getByText('recent')).toBeInTheDocument();
    });

    it('should link resume button to /games/play with gameId query parameter', () => {
      const game = createMockGame({ id: 'game-1', status: 'in_progress' });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const resumeLink = screen.getByText('resume').closest('a');
      expect(resumeLink).toHaveAttribute('href', '/games/play?gameId=game-1&skillLevel=1');
    });

    it('carries the engine + Elo through the resume link for a Maia game', () => {
      // Regression: previously the Resume link only emitted `gameId=` and the
      // play route fell back to Stockfish at the default skill level — a
      // Maia 1600 game would silently reboot as Stockfish Level 5 after
      // navigating home and clicking Resume.
      const game = createMockGame({
        id: 'game-maia',
        status: 'in_progress',
        engineConfig: { kind: 'maia', rating: 1600 },
      });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const resumeLink = screen.getByText('resume').closest('a');
      expect(resumeLink).toHaveAttribute(
        'href',
        '/games/play?gameId=game-maia&engine=maia&elo=1600'
      );
    });

    it('opens the ways to start a game from the new game button', () => {
      const game = createMockGame({ id: 'game-1', status: 'in_progress' });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      fireEvent.click(screen.getByRole('button', { name: 'newGame' }));
      const dialog = screen.getByRole('dialog', { name: 'newGame' });
      expect(within(dialog).getByText('game starts')).toBeInTheDocument();
    });

    it('should not show start game button when in-progress game exists', () => {
      const game = createMockGame({ id: 'game-1', status: 'in_progress' });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.queryByText('startGame')).not.toBeInTheDocument();
    });

    it('should show the "all games" link pointing to /games', () => {
      const game = createMockGame({ id: 'game-1', status: 'in_progress' });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const allGamesLink = screen.getByText('allGames').closest('a');
      expect(allGamesLink).toHaveAttribute('href', '/games');
    });

    it('should use the latest (first) in-progress game from the list', () => {
      const olderGame = createMockGame({
        id: 'game-old',
        engineConfig: { kind: 'stockfish', skillLevel: 3 },
        moves: ['d4'],
        status: 'in_progress',
        playerColor: 'black',
      });
      const newerGame = createMockGame({
        id: 'game-new',
        engineConfig: { kind: 'stockfish', skillLevel: 10 },
        moves: ['e4', 'e5'],
        status: 'in_progress',
        playerColor: 'white',
      });
      mockUseGameList.mockReturnValue({
        games: [newerGame, olderGame],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      // Should show info from newerGame (first in-progress game)
      expect(screen.getByText('level 10')).toBeInTheDocument();
      expect(screen.getByText('2 moves')).toBeInTheDocument();
      expect(screen.getByTestId('color-icon')).toHaveTextContent('white');

      // Resume link should point to the latest in-progress game's id
      const resumeLink = screen.getByText('resume').closest('a');
      expect(resumeLink).toHaveAttribute('href', '/games/play?gameId=game-new&skillLevel=10');
    });
  });

  describe('edge cases', () => {
    it('should show no-games state when all games are completed (none in_progress)', () => {
      const completedGame = createMockGame({
        id: 'game-1',
        status: 'win',
      });
      mockUseGameList.mockReturnValue({
        games: [completedGame],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.getByText('startGame')).toBeInTheDocument();
      expect(screen.queryByText('resume')).not.toBeInTheDocument();
    });

    it('should not show "Recent" label when all games are completed', () => {
      const completedGame = createMockGame({
        id: 'game-1',
        status: 'win',
      });
      mockUseGameList.mockReturnValue({
        games: [completedGame],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.queryByText('recent')).not.toBeInTheDocument();
    });

    it('should handle game with empty moves array', () => {
      const game = createMockGame({
        id: 'game-1',
        status: 'in_progress',
        moves: [],
      });
      mockUseGameList.mockReturnValue({
        games: [game],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(screen.getByText('0 moves')).toBeInTheDocument();
    });

    it('should pick first in-progress game when mixed statuses exist', () => {
      const completedGame = createMockGame({
        id: 'game-done',
        status: 'win',
        engineConfig: { kind: 'stockfish', skillLevel: 1 },
      });
      const inProgressGame = createMockGame({
        id: 'game-active',
        status: 'in_progress',
        engineConfig: { kind: 'stockfish', skillLevel: 8 },
        moves: ['e4', 'e5', 'Nf3', 'Nc6'],
      });
      mockUseGameList.mockReturnValue({
        games: [completedGame, inProgressGame],
        isLoading: false,
      });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      // Should show inProgressGame info (skillLevel 8)
      expect(screen.getByText('level 8')).toBeInTheDocument();
      expect(screen.getByText('4 moves')).toBeInTheDocument();

      // Resume link should use the in-progress game's id, not the completed one
      const resumeLink = screen.getByText('resume').closest('a');
      expect(resumeLink).toHaveAttribute('href', '/games/play?gameId=game-active&skillLevel=8');
    });
  });

  describe('sort parameters', () => {
    it('should pass lastPlayed/desc to useGameList', () => {
      mockUseGameList.mockReturnValue({ games: [], isLoading: false });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      expect(mockUseGameList).toHaveBeenCalledWith('lastPlayed', 'desc');
    });
  });

  describe('"all games" link is always present', () => {
    it('should show skeleton in loading state (no links)', () => {
      mockUseGameList.mockReturnValue({ games: [], isLoading: true });

      const { container } = render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const skeleton = container.querySelector('.animate-pulse');
      expect(skeleton).toBeInTheDocument();
    });

    it('should show "all games" link with no games', () => {
      mockUseGameList.mockReturnValue({ games: [], isLoading: false });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const allGamesLink = screen.getByText('allGames').closest('a');
      expect(allGamesLink).toHaveAttribute('href', '/games');
    });

    it('should show "all games" link with in-progress games', () => {
      const game = createMockGame({ id: 'game-1', status: 'in_progress' });
      mockUseGameList.mockReturnValue({ games: [game], isLoading: false });

      render(<VsAiCard locale="en" gameStarts={<p>game starts</p>} />);

      const allGamesLink = screen.getByText('allGames').closest('a');
      expect(allGamesLink).toHaveAttribute('href', '/games');
    });
  });
});
