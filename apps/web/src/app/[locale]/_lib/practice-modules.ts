/**
 * Learn / nav-side practice module identifiers.
 *
 * `PRACTICE_MODULES` is the UPPER_SNAKE access pattern the learn pages and
 * navigation use (`PRACTICE_MODULES.COORDINATE_QUIZ`), mapped to i18n keys and
 * line icons. It is deliberately NOT derived from `PRACTICE_MODULE_REGISTRY` in
 * `src/lib/practice/registry.ts` and lists fewer modules (only those the learn
 * section links to). The registry is the single source of truth for a
 * module's identity, challenge flag and leaderboard wiring, and its TSDoc is
 * the complete checklist for adding a module; add an entry here only when the
 * learn section or the nav needs to name the module.
 */
import type { PracticeIconName } from '@blindfold-chess/icons';

// Practice module identifiers (kebab-case for URLs)
export const PRACTICE_MODULES = {
  ALGEBRAIC_NOTATION: 'algebraic-notation',
  COORDINATE_QUIZ: 'coordinate-quiz',
  DIAGONAL_QUIZ: 'diagonal-quiz',
  FEN: 'fen',
  KNIGHT_TOUR: 'knight-tour',
  LEGAL_MOVES: 'legal-moves',
  POSITION_MEMORY: 'position-memory',
  SQUARE_COLORS: 'square-colors',
  BOARD_SYMMETRY: 'board-symmetry',
} as const;

export type PracticeModuleId = (typeof PRACTICE_MODULES)[keyof typeof PRACTICE_MODULES];

// Translation key mapping (camelCase for i18n keys)
const PRACTICE_MODULE_TRANSLATION_KEYS: Record<PracticeModuleId, string> = {
  [PRACTICE_MODULES.ALGEBRAIC_NOTATION]: 'algebraicNotation',
  [PRACTICE_MODULES.COORDINATE_QUIZ]: 'coordinateQuiz',
  [PRACTICE_MODULES.DIAGONAL_QUIZ]: 'diagonalQuiz',
  [PRACTICE_MODULES.FEN]: 'fen',
  [PRACTICE_MODULES.KNIGHT_TOUR]: 'knightTour',
  [PRACTICE_MODULES.LEGAL_MOVES]: 'legalMoves',
  [PRACTICE_MODULES.POSITION_MEMORY]: 'positionMemory',
  [PRACTICE_MODULES.SQUARE_COLORS]: 'squareColors',
  [PRACTICE_MODULES.BOARD_SYMMETRY]: 'boardSymmetry',
} as const;

/**
 * Get translation key for a practice module
 * @param moduleId - The practice module identifier
 * @returns Translation key in camelCase format
 */
export function getPracticeModuleTranslationKey(moduleId: PracticeModuleId): string {
  return PRACTICE_MODULE_TRANSLATION_KEYS[moduleId];
}

// The registry id each module's `PracticeIcon` is named by. Written out and
// typed on both sides rather than derived by rewriting the slug's hyphens:
// slugs and registry ids are not related by a rule (the quadrants page,
// `/practice/quadrants`, is `quadrant_anchors`), so a rewrite would compile
// and then miss the day a module like that is added here.
const PRACTICE_MODULE_ICON_NAMES: Record<PracticeModuleId, PracticeIconName> = {
  [PRACTICE_MODULES.ALGEBRAIC_NOTATION]: 'algebraic_notation',
  [PRACTICE_MODULES.COORDINATE_QUIZ]: 'coordinate_quiz',
  [PRACTICE_MODULES.DIAGONAL_QUIZ]: 'diagonal_quiz',
  [PRACTICE_MODULES.FEN]: 'fen',
  [PRACTICE_MODULES.KNIGHT_TOUR]: 'knight_tour',
  [PRACTICE_MODULES.LEGAL_MOVES]: 'legal_moves',
  [PRACTICE_MODULES.POSITION_MEMORY]: 'position_memory',
  [PRACTICE_MODULES.SQUARE_COLORS]: 'square_colors',
  [PRACTICE_MODULES.BOARD_SYMMETRY]: 'board_symmetry',
};

/**
 * The `name` to give `PracticeIcon` for a practice module.
 *
 * @param moduleId - The practice module identifier (kebab-case)
 */
export function getPracticeModuleIconName(moduleId: PracticeModuleId): PracticeIconName {
  return PRACTICE_MODULE_ICON_NAMES[moduleId];
}
