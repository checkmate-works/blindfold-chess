import { useAsyncStorageSettings } from "../../lib/persistent-settings/useAsyncStorageSettings";

/**
 * Memorising seconds offered on a problem's page: the stops of the web's
 * slider (5–60 in steps of 5), picked from a sheet.
 */
export const MEMORIZE_TIME_OPTIONS: readonly number[] = Array.from(
  { length: 12 },
  (_, i) => (i + 1) * 5,
);

/**
 * How long a problem stays on screen before it has to be recreated, kept
 * across problems so the next one opens on the last choice.
 */
export type PositionMemorySettings = {
  memorizeSeconds: number;
};

export const DEFAULT_POSITION_MEMORY_SETTINGS: PositionMemorySettings = {
  memorizeSeconds: 30,
};

const STORAGE_KEY = "POSITION_MEMORY_SETTINGS";

export const usePositionMemorySettings = () =>
  useAsyncStorageSettings<PositionMemorySettings>(
    STORAGE_KEY,
    DEFAULT_POSITION_MEMORY_SETTINGS,
  );
