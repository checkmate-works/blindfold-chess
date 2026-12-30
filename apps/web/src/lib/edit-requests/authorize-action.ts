import type { EditRequestAction } from '@blindfold-chess/features/mobile-api';

/**
 * Who may resolve an edit request, shared by the chunk and position
 * state machines: only the proposer may withdraw their own suggestion, and
 * only the owner of the parent entity may accept or reject it.
 *
 * `proposerId` and `ownerId` are nullable because either account can be
 * deleted after the request was filed; a null id matches nobody.
 */
export function canActOnEditRequest({
  action,
  proposerId,
  ownerId,
  userId,
}: {
  action: EditRequestAction;
  proposerId: string | null;
  ownerId: string | null;
  userId: string;
}): boolean {
  return action === 'withdraw' ? proposerId === userId : ownerId === userId;
}
