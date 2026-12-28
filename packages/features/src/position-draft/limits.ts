/**
 * Size limits of a position draft.
 *
 * The per-field limits are the ones publishing enforces as well: the publish
 * validation imports these same constants, so a draft can never hold content
 * that saves fine but then cannot be published. Lengths are counted in UTF-16
 * code units (`string.length`), which is never fewer than the characters a
 * database column counts, so a value within the limit always fits the column.
 */

/**
 * Longest title of a puzzle or position-memory problem. The `positions.title`
 * column is `varchar(255)`; without this check a longer title reached the
 * database and failed there instead of being reported to the author.
 */
export const POSITION_TITLE_MAX_LENGTH = 255;

/** Longest description of a puzzle or position-memory problem. */
export const POSITION_DESCRIPTION_MAX_LENGTH = 5000;

/**
 * Longest FEN string taken from a client: in a draft, as an exam answer or in
 * a session's URL. A legal FEN is under 100 characters; the bound only stops
 * arbitrary text from being stored or parsed as one.
 */
export const POSITION_FEN_MAX_LENGTH = 100;

/** Longest note on one move of a puzzle's solution. */
export const PUZZLE_NOTE_MAX_LENGTH = 280;

/**
 * Longest SAN token of a solution move. The longest legal SAN (for example
 * `Qa1xb2+` with a promotion suffix) is well under it.
 */
export const PUZZLE_SAN_MAX_LENGTH = 16;

/** Most theme tags, and separately most chunk tags, one draft may carry. */
export const POSITION_DRAFT_MAX_TAG_IDS = 50;

/**
 * Largest payload accepted for saving, in UTF-8 bytes of its JSON text. The
 * field limits above keep an ordinary draft far below it; this bound catches
 * what they do not count (tag ids of arbitrary length, heavy escaping).
 */
export const POSITION_DRAFT_PAYLOAD_MAX_BYTES = 65536;

/**
 * Most saves without an answer that are remembered. Each is remembered by its
 * whole content (up to the payload limit above), which goes into the device
 * storage and, on web, into the body of the next save, where 1 MB is the most
 * a Server Action takes.
 */
export const POSITION_DRAFT_UNANSWERED_MAX = 5;

/**
 * Most drafts one user may keep. Drafts are unpublished work stored on the
 * server; the cap keeps one account from filling the table.
 */
export const POSITION_DRAFTS_MAX_PER_USER = 20;

/**
 * How long the editor waits after the last change before saving the draft,
 * so typing produces one save rather than one per keystroke.
 */
export const POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS = 5000;

/**
 * How long to wait before retrying a save that failed for a transient reason
 * (network, rate limit) when the author makes no further change.
 */
export const POSITION_DRAFT_RETRY_MS = 60_000;
