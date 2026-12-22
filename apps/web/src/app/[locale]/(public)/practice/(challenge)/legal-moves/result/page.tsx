import ChallengeResultLoading from '@/app/[locale]/(public)/practice/(challenge)/_components/ChallengeResultLoading';
import {
  createLeaderboardPracticeResultPage,
  createPracticeResultMetadata,
} from '@/app/[locale]/(public)/practice/_lib/createPracticeResultPage';

import { ResultClient } from './ResultClient';

export const dynamic = 'force-dynamic';

export const generateMetadata = createPracticeResultMetadata({
  i18nKey: 'legalMoves',
  canonicalPath: 'practice/legal-moves/result',
});

export default createLeaderboardPracticeResultPage(ResultClient, {
  practiceId: 'legal-moves',
  module: 'legal_moves',
  resolveKey: (sp) => (typeof sp.piece === 'string' ? sp.piece : 'random'),
  loadingFallback: <ChallengeResultLoading />,
});
