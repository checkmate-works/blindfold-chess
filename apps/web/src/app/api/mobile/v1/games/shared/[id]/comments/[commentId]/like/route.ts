import { setGameCommentLikeForUser } from '@/lib/games/game-comment-writes';
import { isMobileGameCommentShown } from '@/lib/mobile-api/game-comments';
import { likeRoutes } from '@/lib/mobile-api/likes';
import { UUID_RE } from '@/lib/validations/uuid';

export const dynamic = 'force-dynamic';

/**
 * The signed-in member's like on the comment `commentId` of the game `id`.
 *
 * Only a comment the member's comment list sends can be liked or unliked
 * (the list's own judgement). Any other is 404 `notFound` before anything is
 * written, so the route cannot reach a comment the app never showed or tell
 * the member that a hidden one exists. The write itself is the web's
 * (`setGameCommentLikeForUser`), which checks again that the comment is live
 * on a public game.
 */
const routes = likeRoutes<{ id: string; commentId: string }>(
  'games/shared/[id]/comments/[commentId]/like',
  async ({ userId, params: { id, commentId }, liked }) => {
    const shown =
      UUID_RE.test(id) &&
      UUID_RE.test(commentId) &&
      (await isMobileGameCommentShown(userId, id, commentId));
    return shown ? setGameCommentLikeForUser(userId, id, commentId, liked) : { error: 'notFound' };
  }
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
