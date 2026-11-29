/**
 * How long a position-memory problem stays on screen before it has to be
 * recreated, in seconds. Web's slider and mobile's sheet offer the same
 * stops, `MIN_MEMORIZE_SECONDS` to `MAX_MEMORIZE_SECONDS` in steps of
 * `MEMORIZE_SECONDS_STEP`, and open on `DEFAULT_MEMORIZE_SECONDS`.
 */
export const MIN_MEMORIZE_SECONDS = 5;
export const MAX_MEMORIZE_SECONDS = 60;
export const MEMORIZE_SECONDS_STEP = 5;
export const DEFAULT_MEMORIZE_SECONDS = 30;
