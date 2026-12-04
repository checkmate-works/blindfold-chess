import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getLeaderboardIcon } from './icons';

vi.mock('@blindfold-chess/icons', () => ({
  ChessPieceIcon: ({ type, color, size }: { type: string; color: string; size: number }) => (
    <svg data-testid="chess-piece-icon" data-type={type} data-color={color} data-size={size} />
  ),
  PracticeIcon: ({ name, size }: { name: string; size: number }) => (
    <svg data-testid="practice-icon" data-name={name} data-size={size} />
  ),
}));

vi.mock('react-icons/fa', () => ({
  FaQuestion: ({ className }: { className?: string }) => (
    <span data-testid="fa-question" className={className}>
      ?
    </span>
  ),
}));

describe('getLeaderboardIcon', () => {
  describe('piece keys', () => {
    it.each([
      ['king', 'k'],
      ['queen', 'q'],
      ['rook', 'r'],
      ['bishop', 'b'],
      ['knight', 'n'],
    ])('should return ChessPieceIcon for "%s" (pieceType=%s)', (key, expectedType) => {
      render(<>{getLeaderboardIcon('coordinate_quiz', key)}</>);

      const icon = screen.getByTestId('chess-piece-icon');
      expect(icon).toHaveAttribute('data-type', expectedType);
      expect(icon).toHaveAttribute('data-color', 'w');
    });

    it('should use sm size (24) by default for piece keys', () => {
      render(<>{getLeaderboardIcon('legal_moves', 'knight')}</>);

      expect(screen.getByTestId('chess-piece-icon')).toHaveAttribute('data-size', '24');
    });

    it('should use lg size (48) when size is "lg" for piece keys', () => {
      render(<>{getLeaderboardIcon('legal_moves', 'knight', 'lg')}</>);

      expect(screen.getByTestId('chess-piece-icon')).toHaveAttribute('data-size', '48');
    });
  });

  describe('random key', () => {
    it('should return FaQuestion icon for "random"', () => {
      render(<>{getLeaderboardIcon('coordinate_quiz', 'random')}</>);

      expect(screen.getByTestId('fa-question')).toBeInTheDocument();
    });

    it('should use sm class by default for random', () => {
      render(<>{getLeaderboardIcon('coordinate_quiz', 'random')}</>);

      expect(screen.getByTestId('fa-question')).toHaveClass('w-5', 'h-5');
    });

    it('should use lg class when size is "lg" for random', () => {
      render(<>{getLeaderboardIcon('coordinate_quiz', 'random', 'lg')}</>);

      expect(screen.getByTestId('fa-question')).toHaveClass('w-10', 'h-10');
    });
  });

  describe('default / fallback key', () => {
    it('should return the module\'s practice icon for "default" key', () => {
      render(<>{getLeaderboardIcon('coordinate_quiz', 'default')}</>);

      expect(screen.getByTestId('practice-icon')).toHaveAttribute('data-name', 'coordinate_quiz');
    });

    it("should return the module's practice icon for unknown (non-piece, non-random) keys", () => {
      render(<>{getLeaderboardIcon('square_colors', 'something_else')}</>);

      expect(screen.getByTestId('practice-icon')).toHaveAttribute('data-name', 'square_colors');
    });

    it('should use sm size (24) by default for the practice icon', () => {
      render(<>{getLeaderboardIcon('coordinate_quiz', 'default')}</>);

      expect(screen.getByTestId('practice-icon')).toHaveAttribute('data-size', '24');
    });

    it('should use lg size (40) when size is "lg" for the practice icon', () => {
      render(<>{getLeaderboardIcon('coordinate_quiz', 'default', 'lg')}</>);

      expect(screen.getByTestId('practice-icon')).toHaveAttribute('data-size', '40');
    });
  });

  describe('module icon mapping', () => {
    it.each([
      'coordinate_quiz',
      'legal_moves',
      'square_colors',
      'diagonal_quiz',
      'board_symmetry',
      'route_planner',
    ] as const)('should draw the icon of module "%s"', (module) => {
      render(<>{getLeaderboardIcon(module, 'default')}</>);

      expect(screen.getByTestId('practice-icon')).toHaveAttribute('data-name', module);
    });
  });
});
