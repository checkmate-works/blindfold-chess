'use client';

import type {
  FinishedGameEvidence,
  GuestPromotionQualification,
} from '@/lib/games/guest-promotion';
import { classifyGuestPromotionQualification } from '@/lib/games/guest-promotion';

import { useAuth } from '@/app/[locale]/_contexts/AuthContext';

type Args = FinishedGameEvidence & {
  /** Gate until the game is actually over. */
  enabled: boolean;
};

/**
 * Which rank requirement this finished game satisfies, for the signed-out
 * pitch in the finish modal.
 *
 * A signed-in player's win is reported when it ends and graded by the server,
 * which grants the rank on the spot; the finish modal announces that grant.
 * A guest's game is never reported, so there is nothing to grant — this hook
 * answers entirely client-side whether the game satisfies the 1kyu / 1dan
 * game requirement, so the modal can say that a signed-in player's win like
 * this one is recorded toward the rank.
 *
 * Returns null for any signed-in user, provisional ones included: the result
 * report needs only a session, so their wins are graded like everyone
 * else's.
 */
export function useGuestPromotion({
  enabled,
  ...evidence
}: Args): GuestPromotionQualification | null {
  const { user, isLoading } = useAuth();

  if (!enabled || isLoading) return null;
  if (user !== null) return null;

  return classifyGuestPromotionQualification(evidence);
}
