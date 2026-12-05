/*
 * The reveal helpers live in `@blindfold-chess/features/game-record` so the
 * mobile app's finished board and review share them; this module re-exports
 * them so web imports stay put.
 */
export type { RevealableAxes } from '@blindfold-chess/features/game-record';
export { hidesAnyPiece, revealPieces } from '@blindfold-chess/features/game-record';
