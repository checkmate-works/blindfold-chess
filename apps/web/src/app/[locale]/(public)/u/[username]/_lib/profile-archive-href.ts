import type { PositionKind } from '@/lib/positions/kind';

/** The four paginated archives under `/u/[username]`. */
export type ProfileArchive = 'topics' | 'problems' | 'games' | 'articles';

/**
 * Locale-less href for one of a member's archives.
 *
 * Each is its own route tree: the main profile page is the timeline, so an
 * archive can no longer be a query param on it. Problems has no listing of its
 * own and points at its default sub-type. Topics lives at `/posts`, a name
 * kept from before the tabs existed.
 *
 * Every link into an archive goes through here — the tab row, the stats band
 * counts, the empty-timeline hand-off, and the `?tab=` back-compat redirects.
 * Those paths moved once already (`?tab=games` → `/games`); with the mapping
 * written out per call site, the next move silently breaks whichever copies
 * were missed.
 */
export function profileArchiveHref(username: string, archive: ProfileArchive): string {
  if (archive === 'problems') return profileProblemsHref(username, 'puzzle');
  return `/u/${username}/${archive === 'topics' ? 'posts' : archive}`;
}

/**
 * Path below `/u/[username]` of a member's list of each kind of problem. The
 * segments are the routes' own names: `/practice` calls the puzzle one
 * `puzzle`, and `/mypage/problems` the position-memory one `memory`.
 */
export const PROFILE_PROBLEMS_SEGMENT = {
  puzzle: 'problems/puzzles',
  memory: 'problems/position-memory',
} as const satisfies Record<PositionKind, string>;

/** Locale-less href for a member's list of one kind of problem. */
export function profileProblemsHref(username: string, kind: PositionKind): string {
  return `/u/${username}/${PROFILE_PROBLEMS_SEGMENT[kind]}`;
}
