import ChallengeResultLoading from '@/app/[locale]/(public)/practice/(challenge)/_components/ChallengeResultLoading';
import {
  createLeaderboardPracticeResultPage,
  createPracticeResultMetadata,
} from '@/app/[locale]/(public)/practice/_lib/createPracticeResultPage';

import { ResultClient } from './ResultClient';

export const dynamic = 'force-dynamic';

export const generateMetadata = createPracticeResultMetadata({
  i18nKey: 'diagonalQuiz',
  canonicalPath: 'practice/diagonal-quiz/result',
});

export default createLeaderboardPracticeResultPage(ResultClient, {
  practiceId: 'diagonal-quiz',
  module: 'diagonal_quiz',
  resolveKey: () => 'default',
  loadingFallback: <ChallengeResultLoading />,
});
