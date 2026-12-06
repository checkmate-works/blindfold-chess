'use client';

import { parseFenResultData } from '@blindfold-chess/features/fen-practice';

import { ArticleIcon } from '@/app/[locale]/(public)/learn/_lib/article-icons';
import { createPracticeResultClient } from '@/app/[locale]/(public)/practice/_lib/createPracticeResultClient';
import { getRecreationResultLabels } from '@/app/[locale]/(public)/practice/_lib/get-common-practice-labels';

export const ResultClient = createPracticeResultClient({
  moduleSlug: 'fen',
  i18nKey: 'fen',
  titleKey: 'pageTitle',
  resolveScoreTotal: (sp) => {
    const data = parseFenResultData(sp.get('data'));
    return { score: data?.score ?? 0, total: data?.total ?? 0 };
  },
  buildTryAgainUrl: (ctx) => `/${ctx.locale}/practice/fen`,
  buildSettingsUrl: (ctx) => `/${ctx.locale}/practice/fen`,
  buildAverageTimeText: () => undefined,
  showSignUpBanner: false,
  buildScoreStats: (ctx) => {
    const data = parseFenResultData(ctx.searchParams.get('data'));
    return (
      data?.detailedStats ?? {
        correct: ctx.score,
        incorrect: ctx.total - ctx.score,
        total: ctx.total,
      }
    );
  },
  labelOverrides: (ctx) => ({
    accuracySummary: ctx.searchParams.get('scoreText') ?? undefined,
    morePractice: ctx.tPractice('morePractice'),
    ...getRecreationResultLabels(ctx.t),
    averageTime: undefined,
  }),
  extraCompleteProps: (ctx) => {
    const results = parseFenResultData(ctx.searchParams.get('data'))?.results ?? [];
    return {
      problemResults: results,
      relatedModule: {
        href: '/learn/notation/fen-notation',
        icon: <ArticleIcon slug="fen-notation" />,
        title: ctx.t('viewArticle'),
        description: ctx.t('articleDescription'),
      },
    };
  },
});
