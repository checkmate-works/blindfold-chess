'use client';

import { type ReactNode, createContext, useContext } from 'react';

import type { PostAttachment } from '@/lib/games/get-attachments-for-posts';

import type {
  AttachAction,
  DeletePostAction,
  EditPostAction,
  RemoveAttachmentAction,
  ToggleLikeAction,
} from '../_lib/action-types';
import type { MoveNotationLine } from '../_lib/move-notation';
import type { ReplyAttachmentActions } from './ReplyForm';

export type CommentTreeI18n = {
  likeNamespace: string;
  replyNamespace: string;
  deleteNamespace: string;
};

/**
 * Everything a `CommentNode` needs that is constant across one thread —
 * the thread root id, locale, the Server Actions, i18n namespaces, and the
 * per-post attachment / extra-content maps.
 *
 * `rootPostId` and `canReply` are constant *within* a thread but differ
 * between the independent threads `CommentTree` renders, so the provider is
 * mounted once per thread root rather than once for the whole list.
 *
 * Previously these 18 values were passed to `CommentNode` as props and then
 * forwarded verbatim through both recursive `<CommentNode>` call sites — a
 * bucket brigade that forced six edits for every new field. The context
 * carries them instead; only the genuinely per-node props (`node`,
 * `replyGroups` / `flatReplies`, `replyToDisplayName`) remain props.
 */
export type CommentTreeContextValue = {
  rootPostId: string;
  locale: string;
  topicKey: string;
  /** `undefined` when the reader is anonymous — disables Reply / Delete affordances. */
  currentUserId?: string;
  canReply: boolean;
  enableSpoiler: boolean;
  redirectPath: string;
  toggleLikeAction: ToggleLikeAction;
  /**
   * Attachment-aware reply Server Actions (PGN + FEN). Forwarded to
   * every `CommentNode` so the inline `ReplyForm` it spawns can route
   * submits through the right base.
   */
  replyAttachmentActions: ReplyAttachmentActions;
  deletePostAction: DeletePostAction;
  /**
   * Optional in-place edit Server Action. When provided, every author-owned
   * `CommentNode` in the tree exposes an "Edit" button alongside "Delete".
   * Threading this through the tree (rather than letting `CommentNode`
   * import it directly) keeps the per-page wiring centralised in the page
   * component, matching the existing pattern for `deletePostAction` /
   * `toggleLikeAction`.
   */
  editPostAction?: EditPostAction;
  /**
   * Optional attachment-remove Server Action. When provided alongside
   * `attachmentsByPostId`, every author-owned `CommentNode` in the tree
   * surfaces a remove affordance for its attachment in edit mode (per-
   * image for the 1:N image kind, single for the 1:0..1 kinds).
   */
  removeAttachmentAction?: RemoveAttachmentAction;
  /**
   * Optional edit-flow attach actions. Forwarded down to every
   * `CommentNode` so a comment whose post has no current attachment can
   * surface an "Add attachment" affordance in edit mode.
   */
  attachPgnAction?: AttachAction;
  attachFenAction?: AttachAction;
  /**
   * Raw attachment payloads keyed by post id. Threaded through to every
   * `CommentNode` so edit mode can wire remove buttons against the same
   * `getAttachmentsForPosts` result that `extraContentByPostId` was
   * pre-rendered from. Read-side rendering still flows through
   * `extraContentByPostId`.
   */
  attachmentsByPostId?: ReadonlyMap<string, PostAttachment>;
  /** Fallback `<AttachedVideoCard>` title for the edit-side renderer. */
  attachmentFallbackVideoTitle?: string;
  i18n: CommentTreeI18n;
  /**
   * Per-post extra payload, keyed by ANY post id in the tree (root or
   * descendant). Threaded through every `CommentNode` so an attached
   * game / FEN / embed card renders on top-level posts AND on replies.
   * Pages compute this via a single `getAttachmentsForPosts(allPostIds)`
   * call and `renderAttachment(...)` per entry. Posts without a matching
   * entry render nothing extra; existing callsites that omit the prop
   * are unaffected.
   */
  extraContentByPostId?: ReadonlyMap<string, ReactNode>;
  /**
   * When set, comment bodies in this thread are rendered move-notation-aware:
   * a legal SAN run (e.g. "Bxa7 b6") written against this base position
   * becomes a button that opens a board preview. Set only by surfaces that
   * anchor a whole thread to one position (chunks); absent everywhere else,
   * where bodies render as plain linkified text (unchanged behavior).
   */
  moveNotationFen?: string;
  /**
   * Like {@link moveNotationFen}, but for a thread anchored to a whole line of
   * play (a repertoire line): references carry move numbers ("1... e4"), so the
   * parser needs the line's moves to resolve them. Takes precedence when both
   * are set.
   */
  moveNotationLine?: MoveNotationLine;
};

const CommentTreeContext = createContext<CommentTreeContextValue | null>(null);

export function CommentTreeProvider({
  value,
  children,
}: {
  value: CommentTreeContextValue;
  children: ReactNode;
}) {
  return <CommentTreeContext.Provider value={value}>{children}</CommentTreeContext.Provider>;
}

export function useCommentTreeContext(): CommentTreeContextValue {
  const ctx = useContext(CommentTreeContext);
  if (ctx === null) {
    throw new Error('useCommentTreeContext must be used within a CommentTreeProvider');
  }
  return ctx;
}
