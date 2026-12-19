/**
 * The rules for the free-text fields of a profile — display name, bio and
 * country — written once for every path that writes them: registration
 * (`createProfileForUser`), the profile editor (`validateProfileInput`) and
 * the post-registration onboarding step (`saveOnboardingProfile`).
 *
 * Each of those used to carry its own copy of the same sequence of checks,
 * and the copies drifted: registration once had no display-name length check
 * at all, so a request sent past the form stored a 51–255 character name that
 * the profile editor then refused to save. With one copy, a rule added here
 * reaches every entry point at once.
 *
 * What is deliberately *not* shared is the error vocabulary. Each entry point
 * maps a failure to the code its own client already translates
 * (`bio_too_long` for the editor, `bioTooLong` for onboarding), because
 * renaming those codes would change the i18n keys the forms look up. The
 * functions here therefore return either the display-name codes the two
 * callers already agree on, or a bare `{ ok: false }` for the caller to name.
 * Likewise, what an empty display name means differs per entry point (a
 * fallback to the username at registration, an error in the editor), so that
 * decision stays with the caller.
 *
 * Pure: `isLameName` is injected rather than imported, because
 * `@/lib/content/lame-name` is `server-only` and would make this module
 * unloadable in a unit test or a client bundle.
 */
import { containsObjectionableText } from '@/lib/content/objectionable-text';
import { isValidCountryCode } from '@/lib/countries';
import {
  type DisplayNameHomoglyphError,
  checkDisplayNameHomoglyphs,
} from '@/lib/users/display-name-homoglyph';
import { BIO_MAX_LENGTH, DISPLAY_NAME_MAX_LENGTH } from '@/lib/users/profile-limits';

export type DisplayNameError =
  'display_name_too_long' | 'display_name_inappropriate' | DisplayNameHomoglyphError;

/**
 * Check an already-trimmed, non-empty display name, returning the first rule
 * it breaks or `null`.
 *
 * The order is length, then the plain profanity check, then the homoglyph
 * checks, so a name that breaks several rules reports the same code from
 * every entry point. The length check matters even where the form sets
 * `maxLength`: that attribute only constrains typing, and the column behind
 * it is `varchar(255)`, so without this check a request that bypasses the
 * form is bounded by nothing below the database.
 */
export function checkDisplayName(
  displayName: string,
  deps: { isLameName: (name: string) => boolean }
): DisplayNameError | null {
  if (displayName.length > DISPLAY_NAME_MAX_LENGTH) {
    return 'display_name_too_long';
  }
  if (deps.isLameName(displayName)) {
    return 'display_name_inappropriate';
  }
  return checkDisplayNameHomoglyphs(displayName, deps);
}

/**
 * Normalize a raw bio: trim it, store an empty result as `null` (not `''`),
 * and reject anything longer than `BIO_MAX_LENGTH` (`too_long`) or holding a
 * term of the conversation block list (`inappropriate`).
 *
 * The block list is the one posts and comments are refused by
 * (`containsObjectionableText`), so a bio is filtered when it is written as
 * a comment is. It is the first of two checks: the periodic text check
 * (`check-unchecked-bios.ts`) judges the stored bio afterwards, and only a
 * bio it passed is shown to other members in the app.
 */
export function readBio(
  raw: string | null | undefined
): { ok: true; bio: string | null } | { ok: false; error: 'too_long' | 'inappropriate' } {
  const bio = raw?.trim() || null;
  if (bio && bio.length > BIO_MAX_LENGTH) {
    return { ok: false, error: 'too_long' };
  }
  if (bio && containsObjectionableText(bio)) {
    return { ok: false, error: 'inappropriate' };
  }
  return { ok: true, bio };
}

/**
 * Normalize a raw country code: trim, uppercase, store an empty result as
 * `null`, and reject anything that is not a real ISO 3166-1 alpha-2 code.
 *
 * Real membership, not merely two letters. A bare two-letter regex used to
 * accept unassigned codes like `ZZ`, which the server — the trust boundary,
 * since a form's own `<select>` is only a convenience — would then write to
 * `profiles.country`. Such a value fails silently downstream: it renders as a
 * broken flag, and ad country targeting compares the column with the
 * uppercase geo header by `===`, so it simply never matches. Uppercasing
 * first is required by `isValidCountryCode`, which is case-sensitive for the
 * same reason.
 */
export function readCountry(
  raw: string | null | undefined
): { ok: true; country: string | null } | { ok: false } {
  const country = raw?.trim().toUpperCase() || null;
  if (country && !isValidCountryCode(country)) {
    return { ok: false };
  }
  return { ok: true, country };
}
