import { useAsyncStorageSettings } from "../../../lib/persistent-settings/useAsyncStorageSettings";

export type TrainingBoardSettings = {
  /** Draw the starting position's pieces behind the training board. */
  showStartingPosition: boolean;
};

const STORAGE_KEY = "COORDINATE_QUIZ_TRAINING_BOARD";

const DEFAULT_TRAINING_BOARD_SETTINGS: TrainingBoardSettings = {
  showStartingPosition: false,
};

/**
 * How the training board is dressed, remembered on this device: whether the
 * starting position's pieces stand behind the quiz. Off until the player
 * turns it on, which is the empty board training always had.
 *
 * A key of its own rather than a field of `COORDINATE_QUIZ_SETTINGS`: that
 * key holds what the setup screen offers, and everything on the setup screen
 * applies to the challenge and to training alike. This applies to training
 * only (the pieces would give away 32 squares of a ranked run), so it is
 * switched on the training screen and stored apart. It is not one of the
 * account's game preferences either: only this one screen reads it.
 */
export const useTrainingBoardSettings = () =>
  useAsyncStorageSettings<TrainingBoardSettings>(
    STORAGE_KEY,
    DEFAULT_TRAINING_BOARD_SETTINGS,
  );
