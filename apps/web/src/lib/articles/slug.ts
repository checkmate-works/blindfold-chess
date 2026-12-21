import { randomBytes } from 'node:crypto';

/**
 * A new member article's slug: 16 lowercase hex characters from 8 random
 * bytes, made by the server and never changed afterwards.
 *
 * @design Why the member does not choose it
 * `(slug, locale)` is unique across editorial and member articles alike, so
 * they share one URL space under `/articles/`. A member-chosen slug could
 * take a URL an editorial article will want, or one that reads as ours.
 * Deriving it from the title (`deriveSlugFromTitle`, used by the admin form)
 * gives an empty string for a Japanese title. And a slug fixed at creation
 * keeps the URL stable when the title is edited.
 *
 * 64 random bits make a collision unlikely but not impossible; the create path
 * retries once on a unique violation.
 */
export function generateMemberArticleSlug(): string {
  return randomBytes(8).toString('hex');
}
