'use client';

import { useRouter } from 'next/navigation';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';
import { adminErrorMessageFor } from '@/app/admin/_lib/action-errors';
import { deleteChunk } from '@/app/admin/chunks/_actions/deleteChunk';
import { removeMemberArticle } from '@/app/admin/member-articles/_actions/removeMemberArticle';
import { deleteGameAdmin } from '@/app/admin/reports/_actions/deleteGameAdmin';
import { deleteGameCommentAdmin } from '@/app/admin/reports/_actions/deleteGameCommentAdmin';
import { resetProfileContentAdmin } from '@/app/admin/reports/_actions/resetProfileContentAdmin';
import { deletePostAdmin } from '@/app/admin/users/_actions/deletePostAdmin';

import type { ActionResult } from '@/lib/action-types';
import type { FlaggedContentKind } from '@/lib/moderation/flagged-content/kinds';

import { allowFlaggedContent } from '../_actions/allowFlaggedContent';

type Props = {
  kind: FlaggedContentKind;
  id: string;
  /** What the verdict on screen is bound to (`FlaggedContentItem.version`). */
  version: string;
};

const COMMON_LABELS = {
  reasonLabel: 'Reason (recorded in the audit log)',
  cancel: 'Cancel',
  reasonRequired: adminErrorMessageFor('reasonRequired'),
};

/**
 * What takes each kind down: the admin actions that already exist, each of
 * which works without a report, requires a reason and records itself in the
 * audit log. An avatar or a bio is removed by resetting the whole profile.
 * There is deliberately no action that clears only one of the two: resetting
 * is how moderators handle a bad profile already, and two narrower actions
 * would each need an audit action of their own without a need shown so far.
 * Banning the author is not offered here; the author's link leads to the user
 * page, which has it.
 *
 * A chunk is soft-deleted by the chunk list's own admin delete, which here is
 * given the moderator's reason. A member article is taken down by the member
 * article list's own action: its status becomes `removed` and the row stays,
 * so it is the one kind whose button does not say the content is deleted.
 *
 * A chunk edit request has no entry. No admin action removes one, and none
 * was added for this queue: a request is not deleted by anyone today (its
 * proposer withdraws it and the chunk's owner rejects it, and either way it
 * stays listed with its text), so a moderator's removal would be a new kind
 * of write with an audit action of its own. Until one exists the request can
 * be allowed here, and what is left for a bad one is the author's user page
 * (a ban) and the chunk's page, both linked from the row.
 */
const REMOVE_ACTIONS: Record<
  Exclude<FlaggedContentKind, 'chunk_edit_request'>,
  (id: string, reason: string) => Promise<ActionResult>
> = {
  avatar: resetProfileContentAdmin,
  bio: resetProfileContentAdmin,
  post: deletePostAdmin,
  game: deleteGameAdmin,
  game_comment: deleteGameCommentAdmin,
  chunk: deleteChunk,
  article: removeMemberArticle,
};

/** The Remove button's wording, by what removing does to the kind. */
function removeLabels(kind: Exclude<FlaggedContentKind, 'chunk_edit_request'>) {
  if (kind === 'avatar' || kind === 'bio') {
    return {
      button: 'Reset profile',
      title: 'Reset flagged profile',
      confirm: 'Reset',
      confirming: 'Resetting...',
      explanation:
        'Clears the whole public profile, not only what was flagged: the display name, bio, flair, FIDE id, external account names and avatar. The username and country stay.',
    };
  }
  if (kind === 'article') {
    return {
      button: 'Take down',
      title: 'Take down flagged article',
      confirm: 'Take down',
      confirming: 'Taking down...',
      explanation:
        'The article is hidden from everyone but its author, who can no longer edit or publish it and can still delete it. The author is not notified.',
    };
  }
  return {
    button: 'Remove',
    title: 'Remove flagged content',
    confirm: 'Remove',
    confirming: 'Removing...',
    explanation: 'The content is deleted for everyone. The author is not notified.',
  };
}

/**
 * The two decisions about one flagged item (for a chunk edit request, the
 * one: see {@link REMOVE_ACTIONS}). The page refreshes after either, so the
 * item leaves the list and the tabs' counts follow.
 */
export function FlaggedItemActions({ kind, id, version }: Props) {
  const router = useRouter();
  const remove = kind === 'chunk_edit_request' ? null : { kind, ...removeLabels(kind) };

  function refreshOnSuccess(action: (reason: string) => Promise<ActionResult>) {
    return async (reason: string) => {
      const result = await action(reason);
      if (!('error' in result)) router.refresh();
      return result;
    };
  }

  return (
    <div className="flex flex-wrap gap-2">
      {remove && (
        <ReasonConfirmButton
          reasonId={`flagged-remove-${kind}-${id}`}
          labels={{
            ...COMMON_LABELS,
            reasonPlaceholder: 'What was wrong...',
            button: remove.button,
            title: remove.title,
            confirm: remove.confirm,
            confirming: remove.confirming,
          }}
          action={refreshOnSuccess((reason) => REMOVE_ACTIONS[remove.kind](id, reason))}
        >
          <p className="text-sm text-muted-foreground mb-4">{remove.explanation}</p>
        </ReasonConfirmButton>
      )}

      <ReasonConfirmButton
        reasonId={`flagged-allow-${kind}-${id}`}
        tone="primary"
        labels={{
          ...COMMON_LABELS,
          reasonPlaceholder: 'Why this is fine...',
          button: 'Allow',
          title: 'Allow flagged content',
          confirm: 'Allow',
          confirming: 'Allowing...',
        }}
        action={refreshOnSuccess((reason) => allowFlaggedContent({ kind, id, version, reason }))}
      >
        <p className="text-sm text-muted-foreground mb-4">
          Overrides the automated check: the content is no longer flagged and is shown in the app
          too. If it is edited, it is checked again.
        </p>
      </ReasonConfirmButton>
    </div>
  );
}
