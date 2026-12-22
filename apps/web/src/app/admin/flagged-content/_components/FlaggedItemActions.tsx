'use client';

import { useRouter } from 'next/navigation';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';
import { adminErrorMessageFor } from '@/app/admin/_lib/action-errors';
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
 */
const REMOVE_ACTIONS: Record<
  FlaggedContentKind,
  (id: string, reason: string) => Promise<ActionResult>
> = {
  avatar: resetProfileContentAdmin,
  bio: resetProfileContentAdmin,
  post: deletePostAdmin,
  game: deleteGameAdmin,
  game_comment: deleteGameCommentAdmin,
};

/**
 * The two decisions about one flagged item. The page refreshes after either,
 * so the item leaves the list and the tabs' counts follow.
 */
export function FlaggedItemActions({ kind, id, version }: Props) {
  const router = useRouter();
  const isProfile = kind === 'avatar' || kind === 'bio';

  function refreshOnSuccess(action: (reason: string) => Promise<ActionResult>) {
    return async (reason: string) => {
      const result = await action(reason);
      if (!('error' in result)) router.refresh();
      return result;
    };
  }

  return (
    <div className="flex flex-wrap gap-2">
      <ReasonConfirmButton
        reasonId={`flagged-remove-${kind}-${id}`}
        labels={{
          ...COMMON_LABELS,
          reasonPlaceholder: 'What was wrong...',
          ...(isProfile
            ? {
                button: 'Reset profile',
                title: 'Reset flagged profile',
                confirm: 'Reset',
                confirming: 'Resetting...',
              }
            : {
                button: 'Remove',
                title: 'Remove flagged content',
                confirm: 'Remove',
                confirming: 'Removing...',
              }),
        }}
        action={refreshOnSuccess((reason) => REMOVE_ACTIONS[kind](id, reason))}
      >
        <p className="text-sm text-muted-foreground mb-4">
          {isProfile
            ? 'Clears the whole public profile, not only what was flagged: the display name, bio, flair, FIDE id, external account names and avatar. The username and country stay.'
            : 'The content is deleted for everyone. The author is not notified.'}
        </p>
      </ReasonConfirmButton>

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
