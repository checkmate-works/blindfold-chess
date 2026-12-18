'use client';

import { isBoolean } from '@blindfold-chess/features/common';

import { useLocalStorageSettings } from '@/lib/persistent-settings/use-local-storage-settings';

export type CoordinateQuizTrainingBoard = {
  /** Draw the starting position's pieces behind the training board. */
  showStartingPosition: boolean;
};

const STORAGE_KEY = 'coordinateQuiz_trainingBoard';

const DEFAULTS: CoordinateQuizTrainingBoard = {
  showStartingPosition: false,
};

const GUARDS = {
  showStartingPosition: isBoolean,
};

/**
 * How the training board is dressed, remembered on this device: whether the
 * starting position's pieces stand behind the quiz. Off until the player
 * turns it on, which is the empty board training always had.
 *
 * A key of its own rather than a field of `coordinateQuiz_settings`: that key
 * holds what the setup screen offers, and everything on the setup screen
 * applies to the challenge and to training alike. This applies to training
 * only (the pieces would give away 32 squares of a ranked run), so it is
 * switched on the training screen and stored apart, and the rule about the
 * setup screen stays true. It is not an account-synced board preference
 * either: only this one screen reads it.
 */
export function useCoordinateQuizTrainingBoard() {
  return useLocalStorageSettings(STORAGE_KEY, DEFAULTS, GUARDS);
}
