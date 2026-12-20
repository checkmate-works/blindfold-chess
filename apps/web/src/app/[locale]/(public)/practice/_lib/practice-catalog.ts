import {
  practiceLevel,
  sortByPracticeListOrder,
} from '@blindfold-chess/features/practice-registry';

import type { PracticeMenuType } from '@/lib/db/practice-menu-types';

/** One practice module as the practice list shows it. */
export type PracticeCatalogEntry = {
  /** Route segment under `/practice`. */
  readonly id: string;
  /** Keys the emoji, the rank mapping and the card's example band. */
  readonly menuType: PracticeMenuType;
  /** Full message key of the module's title. */
  readonly titleKey: string;
};

/**
 * Every module the practice list offers, written down grouped by difficulty
 * band (`practiceLevel`). The list shows them in the order both apps share
 * instead; see `PRACTICE_CATALOG`.
 */
const PRACTICE_CATALOG_ENTRIES = [
  {
    id: 'square-colors',
    menuType: 'square_colors',
    titleKey: 'practice.squareColors.title',
  },
  {
    id: 'coordinate-quiz',
    menuType: 'coordinate_quiz',
    titleKey: 'practice.coordinateQuiz.title',
  },
  {
    id: 'legal-moves',
    menuType: 'legal_moves',
    titleKey: 'practice.legalMoves.title',
  },
  {
    id: 'diagonal-quiz',
    menuType: 'diagonal_quiz',
    titleKey: 'practice.diagonalQuiz.title',
  },
  {
    id: 'board-symmetry',
    menuType: 'board_symmetry',
    titleKey: 'practice.boardSymmetry.title',
  },
  {
    id: 'route-planner',
    menuType: 'route_planner',
    titleKey: 'practice.routePlanner.title',
  },
  {
    id: 'position-memory',
    menuType: 'position_memory',
    titleKey: 'practice.positionMemory.title',
  },
  { id: 'puzzle', menuType: 'puzzle', titleKey: 'practice.puzzle.title' },
  {
    id: 'knight-tour',
    menuType: 'knight_tour',
    titleKey: 'practice.knightTour.title',
  },
  { id: 'recall', menuType: 'recall', titleKey: 'recall.title' },
  {
    id: 'algebraic-notation',
    menuType: 'algebraic_notation',
    titleKey: 'practice.algebraicNotation.title',
  },
  { id: 'fen', menuType: 'fen', titleKey: 'practice.fen.title' },
  {
    id: 'quadrants',
    menuType: 'quadrant_anchors',
    titleKey: 'practice.quadrantAnchors.title',
  },
] as const satisfies readonly PracticeCatalogEntry[];

/**
 * Compile-time check that every registered practice module has a catalog
 * entry. A module missing here is simply absent from /practice, with no
 * runtime error, so the omission is caught by the compiler instead: adding a
 * module to `PRACTICE_MODULE_REGISTRY` without listing it here fails
 * typecheck with the missing `menuType` named in the error.
 */
type MenuTypeMissingFromCatalog = Exclude<
  PracticeMenuType,
  (typeof PRACTICE_CATALOG_ENTRIES)[number]['menuType']
>;
const _everyModuleIsListed: [MenuTypeMissingFromCatalog] extends [never]
  ? true
  : MenuTypeMissingFromCatalog = true;

/**
 * Every module, in the order the practice list shows them: the order the
 * app's practice tab shares (`PRACTICE_LIST_ORDER`), so a module sits in
 * the same place on both.
 */
export const PRACTICE_CATALOG: readonly PracticeCatalogEntry[] = sortByPracticeListOrder(
  PRACTICE_CATALOG_ENTRIES,
  (entry) => entry.menuType
);

/**
 * The other modules in the band `id` is listed under, in list order. Empty
 * for an id the catalog does not know.
 */
export function relatedPractices(id: string): PracticeCatalogEntry[] {
  const self = PRACTICE_CATALOG.find((entry) => entry.id === id);
  if (!self) return [];
  const level = practiceLevel(self.menuType);
  return PRACTICE_CATALOG.filter(
    (entry) => practiceLevel(entry.menuType) === level && entry.id !== id
  );
}
