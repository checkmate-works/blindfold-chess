import type { GameOutcome } from '@/lib/games/saved-game-types';

export { formatLastMove } from '@blindfold-chess/features/chess-core';

/**
 * `status` is typed as the outcome union, but it is read back from stored
 * games (local storage, saved rows), so a value outside the union can still
 * arrive at run time. Both functions below keep drawing such a value as a
 * game in progress, as they always have. What the `never` binding adds is
 * for the union itself: a new outcome stops compiling here until it is
 * given its own look, instead of being drawn as "in progress" unnoticed.
 */
export function getStatusStyles(status: GameOutcome): string {
  switch (status) {
    case 'win':
      return 'text-success bg-success/10';
    case 'loss':
      return 'text-destructive bg-destructive/10';
    case 'draw':
      return 'text-warning bg-warning/10';
    case 'in_progress':
      return 'text-info bg-info/10';
    default: {
      const _exhaustive: never = status;
      void _exhaustive;
      return 'text-info bg-info/10';
    }
  }
}

export function getStatusIcon(status: GameOutcome): string {
  switch (status) {
    case 'win':
      return '✓';
    case 'loss':
      return '✗';
    case 'draw':
      return '=';
    case 'in_progress':
      return '⏸';
    default: {
      const _exhaustive: never = status;
      void _exhaustive;
      return '⏸';
    }
  }
}
