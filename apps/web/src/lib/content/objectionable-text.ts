/**
 * A short block list for the text members publish, applied when it is
 * written and again when it is edited, on the web and from the app alike:
 *
 * - conversation bodies — topic posts and replies (comments under
 *   announcements included) through `validateContentValue`, and comments on
 *   published games (`game-comment-writes.ts`);
 * - a published game's title and description, when it is published and when
 *   its owner edits them (`findObjectionableGameText`);
 * - profile bios, when they are saved (`readBio`).
 *
 * The write is refused before anything is stored, which is the "filter
 * objectionable content before it is posted" that app-store review asks of
 * apps hosting user-generated content. The automatic text check
 * (`text-check.ts`) judges what passes this list afterwards; it is a
 * classifier, not a list, and decides what the app shows.
 *
 * What it aims at: slurs and explicit sexual terms. Mild swearing is
 * deliberately out of scope — members venting about a blunder is ordinary
 * chess talk, and blocking it would mostly produce false positives.
 *
 * Why not the username list (`isLameName`): that vocabulary was built for
 * usernames and contains words such as `resign`, `cheat` and `cancer` that
 * a chess conversation uses all the time. Running it over post bodies would
 * refuse ordinary game discussion.
 *
 * Known gaps, accepted on purpose: the list is English-centred (with a few
 * common Russian transliterations), so other languages and paraphrases
 * pass. Reporting covers what slips through — members report, a moderator
 * reviews and deletes. Titles and descriptions of chunks and positions, and
 * images, are not filtered here; they rely on reporting.
 *
 * Matching is per token, not per substring, so that place names and
 * ordinary words that merely contain a blocked word (`Scunthorpe`, `Slutsk`,
 * `flame retardant`, `Pedro`) are not refused.
 *
 * Words left out because they are ordinary words in a language members
 * write in: `pedo` (everyday Spanish slang, as in "ni pedo" or "qué pedo")
 * and `kunt` (a Dutch verb form, "je kunt" = "you can"). The racial slur is
 * listed as its whole forms rather than as the prefix `nigg`, which would
 * also refuse the English `niggle` / `niggling`.
 *
 * Adding a word: it must not collide with a word members use in normal
 * conversation in any language, a place name or a personal name — remember
 * the substitutions below and that a prefix entry matches every longer word,
 * so prefer exact forms. Add the sentence that must keep passing to the
 * "lets ordinary conversation through" test alongside the new blocked
 * example.
 */

/** Tokens refused when they match exactly. */
const BLOCKED_TOKENS: ReadonlySet<string> = new Set([
  'fag',
  'fags',
  'faggot',
  'faggots',
  'nigger',
  'niggers',
  'nigga',
  'niggas',
  'slut',
  'sluts',
  'slutty',
  'whore',
  'whores',
  'retard',
  'retards',
  'retarded',
  'cunt',
  'cunts',
  'cyka',
  'pidar',
  'pidr',
  'buttsex',
]);

/**
 * Tokens refused when they start with one of these. Kept to stems whose
 * every continuation is the term itself; a stem that also begins an ordinary
 * word belongs in `BLOCKED_TOKENS` as its exact forms instead.
 */
const BLOCKED_PREFIXES: readonly string[] = ['cunniling'];

/**
 * Look-alike characters folded back to letters, so `sl0t`-style spellings
 * are caught. Applied after NFKC and lower-casing.
 */
const LOOKALIKE_SUBSTITUTIONS: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '@': 'a',
  $: 's',
};

const LOOKALIKE_PATTERN = /[01345@$]/g;
const TOKEN_SEPARATOR = /[^\p{L}\p{N}]+/u;

function tokenize(text: string): string[] {
  return text.split(TOKEN_SEPARATOR).filter((token) => token.length > 0);
}

/**
 * Whether `text` contains a blocked word.
 *
 * Normalisation: NFKC (folds full-width and compatibility forms), lower
 * case, look-alike substitution, then split on anything that is not a
 * letter or a digit. Numeric tokens alone are not blocked: they can be ratings.
 */
export function containsObjectionableText(text: string): boolean {
  const folded = text.normalize('NFKC').toLowerCase();

  // Match the original spelling as well as its folded form.
  if (tokenize(folded).some((token) => BLOCKED_TOKENS.has(token))) return true;

  const substituted = folded.replace(
    LOOKALIKE_PATTERN,
    (char) => LOOKALIKE_SUBSTITUTIONS[char] ?? char
  );
  return tokenize(substituted).some(
    (token) =>
      BLOCKED_TOKENS.has(token) || BLOCKED_PREFIXES.some((prefix) => token.startsWith(prefix))
  );
}
