import { PracticeResultSkeleton } from '@/app/[locale]/(public)/practice/_components/PracticeResultSkeleton';

/**
 * The inline result placeholder a challenge session shows while its finished
 * run is saved and the redirect to the result page is in flight. It reserves
 * the same blocks as that page's {@link ChallengeResultLoading}, so the panel
 * does not change shape between the two.
 */
export function ChallengeRunResultSkeleton() {
  return <PracticeResultSkeleton grantsExp showsSignUpBanner showsRecordSection />;
}
