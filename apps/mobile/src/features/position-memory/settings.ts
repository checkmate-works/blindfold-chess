import {
  DEFAULT_MEMORIZE_SECONDS,
  MAX_MEMORIZE_SECONDS,
  MEMORIZE_SECONDS_STEP,
  MIN_MEMORIZE_SECONDS,
} from "@blindfold-chess/features/position-memory";

import { useAsyncStorageSettings } from "../../lib/persistent-settings/useAsyncStorageSettings";
import { DEFAULT_DISPLAY_MODE, type DisplayMode } from "./display-mode";

/**
 * Memorising seconds offered on a problem's page: the stops of the web's
 * slider (5–60 in steps of 5), picked from a sheet.
 */
export const MEMORIZE_TIME_OPTIONS: readonly number[] = Array.from(
  {
    length:
      (MAX_MEMORIZE_SECONDS - MIN_MEMORIZE_SECONDS) / MEMORIZE_SECONDS_STEP + 1,
  },
  (_, i) => MIN_MEMORIZE_SECONDS + i * MEMORIZE_SECONDS_STEP,
);

/**
 * How long a problem stays on screen before it has to be recreated, and
 * whether it is shown as a board or as the piece list, kept across problems
 * so the next one opens on the last choice: both are how the player
 * studies, not a property of the problem.
 */
export type PositionMemorySettings = {
  memorizeSeconds: number;
  displayMode: DisplayMode;
};

export const DEFAULT_POSITION_MEMORY_SETTINGS: PositionMemorySettings = {
  memorizeSeconds: DEFAULT_MEMORIZE_SECONDS,
  displayMode: DEFAULT_DISPLAY_MODE,
};

const STORAGE_KEY = "POSITION_MEMORY_SETTINGS";

export const usePositionMemorySettings = () =>
  useAsyncStorageSettings<PositionMemorySettings>(
    STORAGE_KEY,
    DEFAULT_POSITION_MEMORY_SETTINGS,
  );
