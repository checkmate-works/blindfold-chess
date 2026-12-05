/*
 * The guest-promotion classifier lives in
 * `@blindfold-chess/features/dojo-journey` so the mobile app's finish sheet
 * grades a signed-out player's game with the same rules; this module
 * re-exports it so web imports stay put.
 */
export type {
  FinishedGameEvidence,
  GuestPromotionQualification,
} from '@blindfold-chess/features/dojo-journey';
export { classifyGuestPromotionQualification } from '@blindfold-chess/features/dojo-journey';
