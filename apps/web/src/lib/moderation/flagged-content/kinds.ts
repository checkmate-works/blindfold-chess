/**
 * The kinds of member content the automated checks judge, as the tabs of the
 * review queue (`/admin/flagged-content`) and the links to it use them.
 *
 * Kept apart from `./queries.ts`, which is server-only: the admin
 * notification kinds and Client Components read this list and the link.
 */
export const FLAGGED_CONTENT_KINDS = [
  'avatar',
  'bio',
  'post',
  'game',
  'game_comment',
  'chunk',
  'chunk_edit_request',
  'problem',
  'problem_revision',
  'position_edit_request',
  'article',
] as const;

export type FlaggedContentKind = (typeof FLAGGED_CONTENT_KINDS)[number];

/** The review queue, opened on `kind`'s tab, or on its default tab without one. */
export function flaggedContentHref(kind?: FlaggedContentKind): string {
  return kind ? `/admin/flagged-content?kind=${kind}` : '/admin/flagged-content';
}
