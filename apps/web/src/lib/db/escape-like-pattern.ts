/**
 * Escapes the characters LIKE / ILIKE gives a meaning to, so that text someone
 * typed matches itself. Without it `_`, which usernames contain, matches any
 * one character. Add the wildcards of the pattern around the result.
 */
export function escapeLikePattern(text: string): string {
  return text.replace(/[%_\\]/g, '\\$&');
}
