import type { MobileProblemKind } from '@blindfold-chess/features/mobile-api';

/**
 * How the mobile API names the kind of a problem the app is offered, from its
 * `positions.type`. The third type, `'sequence'`, has no page in the app and
 * must be left out before this: every query for offered problems does
 * (`offeredProblemsSql`), as does `isPositionKind` for a row read otherwise.
 */
export function toMobileProblemKind(type: string): MobileProblemKind {
  return type === 'puzzle' ? 'puzzle' : 'memoryPosition';
}
