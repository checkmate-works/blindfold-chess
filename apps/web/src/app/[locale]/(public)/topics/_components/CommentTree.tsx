import type { CommentTreeNode } from '../_lib/comment-tree';
import { groupReplies } from '../_lib/comment-tree';
import { canUserReply } from '../_lib/permissions';
import { CommentNode } from './CommentNode';
import { type CommentTreeContextValue, CommentTreeProvider } from './CommentTreeContext';

/**
 * What the threads share is declared once, on the context. The tree itself
 * derives `rootPostId` and `canReply`, which differ per thread.
 */
type Props = Omit<CommentTreeContextValue, 'rootPostId' | 'canReply'> & {
  /** Root nodes already built by `buildCommentTree`. */
  comments: CommentTreeNode[];
  /**
   * Override the `rootPostId` passed down to every rendered `CommentNode`
   * (and through to the inline `ReplyForm` it spawns). Defaults to each
   * root's own id, which is correct when each entry in `comments` is
   * itself the head of an independent thread (e.g. position-memory /
   * puzzle, where every top-level comment owns its own URL hash anchor
   * and createReply redirect target).
   *
   * On topic post detail pages (`/topics/<family>/<key>/posts/<postId>`)
   * the actual thread root is the OP,
   * which is rendered separately above the tree; the entries in
   * `comments` are direct replies to the OP, promoted to roots for
   * layout purposes only. Their database `rootPostId` is still the
   * OP's id, and the createReply redirect must land on the OP's URL
   * (`/posts/${OP.id}`), not on `/posts/${reply.id}`. Pass the OP's id
   * here so the inline ReplyForm binds the right `postId` and the
   * redirect resolves to a URL whose page actually contains the new
   * reply.
   */
  threadRootPostId?: string;
};

/**
 * Server-rendered comment thread (three-level layout).
 *
 * Resolves per-root reply permission once on the server (reply permission
 * lives on the top-level post; every descendant inherits it), groups each
 * root's descendant tree by first-level reply via `groupReplies`, then hands
 * the root + reply groups to `CommentNode` (client) for collapse / spoiler-
 * reveal / inline reply-form state. Indentation is structurally capped at
 * two levels: a first-level reply gets one indent, everything deeper under
 * it gets a second indent and is flattened (with an "@<parent>" prefix when
 * the parent is not the first-level reply itself). The layout therefore
 * cannot break under deep reply chains, regardless of how deep the
 * underlying `parent_id` data goes.
 */
export async function CommentTree({
  comments,
  locale,
  topicKey,
  currentUserId,
  enableSpoiler,
  redirectPath,
  toggleLikeAction,
  replyAttachmentActions,
  deletePostAction,
  editPostAction,
  removeAttachmentAction,
  attachPgnAction,
  attachFenAction,
  attachmentsByPostId,
  attachmentFallbackVideoTitle,
  i18n,
  threadRootPostId,
  extraContentByPostId,
  moveNotationFen,
  moveNotationLine,
}: Props) {
  const canReplyByRootId = new Map<string, boolean>();
  await Promise.all(
    comments.map(async (root) => {
      const allowed = await canUserReply({
        userId: currentUserId,
        postUserId: root.userId,
        replyPermission: root.replyPermission,
      });
      canReplyByRootId.set(root.id, allowed);
    })
  );

  return (
    <div className="space-y-6">
      {comments.map((root) => (
        // One provider per thread root: `rootPostId` and `canReply` differ
        // between roots, the other values are shared. CommentNode and its
        // recursive descendants read all of them from context.
        <CommentTreeProvider
          key={root.id}
          value={{
            rootPostId: threadRootPostId ?? root.id,
            locale,
            topicKey,
            currentUserId,
            canReply: canReplyByRootId.get(root.id) ?? false,
            enableSpoiler,
            redirectPath,
            toggleLikeAction,
            replyAttachmentActions,
            deletePostAction,
            editPostAction,
            removeAttachmentAction,
            attachPgnAction,
            attachFenAction,
            attachmentsByPostId,
            attachmentFallbackVideoTitle,
            i18n,
            extraContentByPostId,
            moveNotationFen,
            moveNotationLine,
          }}
        >
          <CommentNode node={root} replyGroups={groupReplies(root)} />
        </CommentTreeProvider>
      ))}
    </div>
  );
}
