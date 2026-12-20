import { checkDisplayName, readBio, readCountry } from '@/lib/users/profile-text-rules';

import {
  CHESS_USERNAME_PATTERN,
  FIDE_ID_PATTERN,
  INSTAGRAM_USERNAME_PATTERN,
  OPTIONAL_FIELD_MAX_LENGTH,
  X_USERNAME_PATTERN,
  YOUTUBE_HANDLE_PATTERN,
} from './profile-field-rules';

/**
 * Validated, normalized values ready to be written to `profiles`. Optional
 * fields are `null` (not `undefined` / `''`) so the update is a genuine
 * full overwrite and the activity-log diff compares like with like.
 *
 * This is the canonical list of editable profile fields: `ProfileInput`,
 * `ProfileFields` and `PROFILE_WRITE_KEYS` all derive from its keys, so adding
 * a social link here is a compile error everywhere it has to be handled rather
 * than a field that silently skips client validation.
 */
export type ProfileWriteValues = {
  displayName: string;
  bio: string | null;
  country: string | null;
  flair: string | null;
  fideId: string | null;
  chesscomUsername: string | null;
  lichessUsername: string | null;
  xUsername: string | null;
  instagramUsername: string | null;
  youtubeHandle: string | null;
};

/** The editable profile fields, by name. */
export type ProfileFieldKey = keyof ProfileWriteValues;

/** Raw, untrusted field values as they arrive from the client. */
export type ProfileInput = Partial<Record<ProfileFieldKey, string>>;

/** The keys written by a profile update, in the order the log lists them. */
export const PROFILE_WRITE_KEYS = [
  'displayName',
  'bio',
  'country',
  'flair',
  'fideId',
  'chesscomUsername',
  'lichessUsername',
  'xUsername',
  'instagramUsername',
  'youtubeHandle',
] as const satisfies readonly ProfileFieldKey[];

/**
 * Error codes surfaced to the client. They are the keys of
 * `SERVER_ERROR_MAP` in `./profile-validation`, which turns each into an
 * i18n message next to the offending field — so these strings are part of
 * the client contract and must not be renamed casually.
 */
export type ProfileValidationError =
  | 'display_name_required'
  | 'display_name_too_long'
  | 'display_name_inappropriate'
  | 'display_name_impersonation'
  | 'bio_too_long'
  | 'bio_inappropriate'
  | 'invalid_country'
  | 'flair_too_long'
  | 'flair_not_allowed'
  | 'fide_id_too_long'
  | 'fide_id_invalid_format'
  | 'chesscom_username_too_long'
  | 'chesscom_username_invalid_format'
  | 'lichess_username_too_long'
  | 'lichess_username_invalid_format'
  | 'x_username_too_long'
  | 'x_username_invalid_format'
  | 'instagram_username_too_long'
  | 'instagram_username_invalid_format'
  | 'youtube_handle_too_long'
  | 'youtube_handle_invalid_format';

export type ProfileValidationResult =
  { ok: true; values: ProfileWriteValues } | { ok: false; error: ProfileValidationError };

/** Per-field limit + pattern for the optional free-text fields. */
type OptionalFieldRule = {
  readonly maxLength: number;
  readonly tooLong: ProfileValidationError;
  readonly pattern?: RegExp;
  readonly invalidFormat?: ProfileValidationError;
};

const OPTIONAL_FIELD_RULES = {
  flair: { maxLength: OPTIONAL_FIELD_MAX_LENGTH.flair, tooLong: 'flair_too_long' },
  fideId: {
    maxLength: OPTIONAL_FIELD_MAX_LENGTH.fideId,
    tooLong: 'fide_id_too_long',
    pattern: FIDE_ID_PATTERN,
    invalidFormat: 'fide_id_invalid_format',
  },
  chesscomUsername: {
    maxLength: OPTIONAL_FIELD_MAX_LENGTH.chesscomUsername,
    tooLong: 'chesscom_username_too_long',
    pattern: CHESS_USERNAME_PATTERN,
    invalidFormat: 'chesscom_username_invalid_format',
  },
  lichessUsername: {
    maxLength: OPTIONAL_FIELD_MAX_LENGTH.lichessUsername,
    tooLong: 'lichess_username_too_long',
    pattern: CHESS_USERNAME_PATTERN,
    invalidFormat: 'lichess_username_invalid_format',
  },
  xUsername: {
    maxLength: OPTIONAL_FIELD_MAX_LENGTH.xUsername,
    tooLong: 'x_username_too_long',
    pattern: X_USERNAME_PATTERN,
    invalidFormat: 'x_username_invalid_format',
  },
  instagramUsername: {
    maxLength: OPTIONAL_FIELD_MAX_LENGTH.instagramUsername,
    tooLong: 'instagram_username_too_long',
    pattern: INSTAGRAM_USERNAME_PATTERN,
    invalidFormat: 'instagram_username_invalid_format',
  },
  youtubeHandle: {
    maxLength: OPTIONAL_FIELD_MAX_LENGTH.youtubeHandle,
    tooLong: 'youtube_handle_too_long',
    pattern: YOUTUBE_HANDLE_PATTERN,
    invalidFormat: 'youtube_handle_invalid_format',
  },
} as const satisfies Record<string, OptionalFieldRule>;

type OptionalFieldName = keyof typeof OPTIONAL_FIELD_RULES;

/** Trim, then collapse an empty result to `null`. */
function normalize(value: string | undefined): string | null {
  return value?.trim() || null;
}

/** The checks {@link validateProfileInput} takes from its caller. */
export type ProfileValidationDeps = {
  isLameName: (name: string) => boolean;
  /** Whether a (non-empty, trimmed) flair is one the picker offers. */
  isAllowedFlair: (flair: string) => boolean;
};

/**
 * Validate and normalize one profile update.
 *
 * Pure: the profanity check and the flair rule are injected rather than
 * imported, because `@/lib/content/lame-name` and
 * `@/lib/users/flair-allow-list` are `server-only` (the second loads the
 * whole emoji set), and pulling them in would make this module — the one
 * piece of `updateProfile` worth testing exhaustively — unloadable outside a
 * server environment and heavy in the form's bundle. The Server Action
 * supplies the real checks.
 *
 * Extracted from the action so these rules can be exercised directly: they
 * previously sat inline among the auth guard, the previous-row SELECT, the
 * UPDATE and the activity-log write, so every rule assertion had to stand up
 * a mocked database, Supabase client and rate limiter first.
 */
export function validateProfileInput(
  input: ProfileInput,
  deps: ProfileValidationDeps
): ProfileValidationResult {
  // Display name does not require uniqueness (same approach as X/Instagram).
  // Username serves as the unique identifier.
  const displayName = input.displayName?.trim();
  if (!displayName) {
    return { ok: false, error: 'display_name_required' };
  }
  const displayNameError = checkDisplayName(displayName, deps);
  if (displayNameError) {
    return { ok: false, error: displayNameError };
  }

  const bio = readBio(input.bio);
  if (!bio.ok) {
    return { ok: false, error: bio.error === 'too_long' ? 'bio_too_long' : 'bio_inappropriate' };
  }

  const country = readCountry(input.country);
  if (!country.ok) {
    return { ok: false, error: 'invalid_country' };
  }

  const optional = {} as Record<OptionalFieldName, string | null>;
  for (const field of Object.keys(OPTIONAL_FIELD_RULES) as OptionalFieldName[]) {
    const rule: OptionalFieldRule = OPTIONAL_FIELD_RULES[field];
    const value = normalize(input[field]);
    if (value) {
      if (value.length > rule.maxLength) {
        return { ok: false, error: rule.tooLong };
      }
      if (rule.pattern && rule.invalidFormat && !rule.pattern.test(value)) {
        return { ok: false, error: rule.invalidFormat };
      }
    }
    optional[field] = value;
  }
  if (optional.flair && !deps.isAllowedFlair(optional.flair)) {
    return { ok: false, error: 'flair_not_allowed' };
  }

  return {
    ok: true,
    values: { displayName, bio: bio.bio, country: country.country, ...optional },
  };
}
