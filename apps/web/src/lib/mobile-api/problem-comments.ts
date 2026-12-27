/**
 * Problem Comments for the App (アプリ向け問題コメント)
 *
 * The comments under a puzzle or a position-memory problem: which problems
 * have a thread in the app, and what the shared comment routes
 * (`topic-comment-routes.ts`) need to write to one. Everything else, from who
 * sees a comment to the rate limits, is theirs.
 *
 * A thread is open exactly where the problem's page is: on a problem an
 * operator featured, and on the viewer's own (`offeredProblemsSql`). Another
 * member's problem that is not featured has no page in the app, so its
 * comments answer "not found" too.
 */
import { supportedLocaleOrDefault } from '@/i18n/supported-locale';
import 'server-only';

import type { PositionKind } from '@/lib/positions/kind';

import {
  getPositionMemoryPostParams,
  getPositionPuzzlePostParams,
} from '@/app/[locale]/(public)/practice/(free-play)/_lib/wrapper-config';

import { readOfferedProblem } from './offered-problem';
import type { ResolveMobileTopic } from './topic-comment-routes';
import type { MobileWritableTopic } from './topic-comment-write';

/**
 * The problem `id` of `kind` as `authorId` reads and writes its comments, or
 * `null` when the app does not offer them that problem: the web's own
 * parameters for a comment on it, and the reply permission its form sends.
 */
export async function problemWritableTopic(
  kind: PositionKind,
  authorId: string,
  locale: string,
  id: string
): Promise<MobileWritableTopic | null> {
  const problem = await readOfferedProblem(kind, id, authorId);
  if (!problem) return null;
  const getParams = kind === 'puzzle' ? getPositionPuzzlePostParams : getPositionMemoryPostParams;
  // The row's own id, not the URL's: a UUID matches in any letter case, but
  // the comments are stored under the text the web uses.
  const { formData: _formData, ...params } = await getParams(locale, problem.id, new FormData());
  return {
    ...params,
    replyPermission: 'everyone',
    ...(kind === 'puzzle' ? { hasSpoilers: true } : {}),
  };
}

/** The resolver of the comment routes under `puzzles/[id]` or `position-memory/[id]`. */
export function resolveProblemTopic(kind: PositionKind): ResolveMobileTopic<{ id: string }> {
  return (request, { id }, viewerId) =>
    problemWritableTopic(
      kind,
      viewerId,
      supportedLocaleOrDefault(new URL(request.url).searchParams.get('locale')),
      id
    );
}
