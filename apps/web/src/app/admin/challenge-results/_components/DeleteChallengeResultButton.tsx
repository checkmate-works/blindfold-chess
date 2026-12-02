'use client';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';

import { deleteChallengeResult } from '../_actions/deleteChallengeResult';

/**
 * Removes one challenge result after the admin names the result and gives a
 * reason.
 *
 * The modal restates which result is about to go (`labels.target`) and what
 * removing it does (`labels.description`), because the effect reaches past
 * the row: the score leaves the rankings and the player's best, and its Exp is
 * taken back. An empty reason is caught here; the action checks it again.
 *
 * There is no `router.refresh()`: the action revalidates the list, which
 * drops the row's button and shows it as removed.
 */
export function DeleteChallengeResultButton({
  resultId,
  labels,
}: {
  resultId: string;
  labels: {
    button: string;
    title: string;
    /** The result being removed: player, menu, key and score, already formatted. */
    target: string;
    /** What the removal changes and what it keeps. */
    description: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    cancel: string;
    confirm: string;
    reasonRequired: string;
  };
}) {
  return (
    <ReasonConfirmButton
      reasonId={`delete-challenge-result-reason-${resultId}`}
      labels={labels}
      action={(reason) => deleteChallengeResult(resultId, reason)}
    >
      <p className="text-sm font-medium mb-1">{labels.target}</p>
      <p className="text-sm text-muted-foreground mb-4">{labels.description}</p>
    </ReasonConfirmButton>
  );
}
