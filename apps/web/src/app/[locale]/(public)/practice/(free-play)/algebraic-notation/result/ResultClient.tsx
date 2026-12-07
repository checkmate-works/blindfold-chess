'use client';

import { ArticleIcon } from '@/app/[locale]/(public)/learn/_lib/article-icons';
import { createPracticeResultClient } from '@/app/[locale]/(public)/practice/_lib/createPracticeResultClient';

export const ResultClient = createPracticeResultClient({
  moduleSlug: 'algebraic-notation',
  i18nKey: 'algebraicNotation',
  titleKey: 'pageTitle',
  buildTryAgainUrl: (ctx) =>
    `/${ctx.locale}/practice/algebraic-notation/session#algebraic-notation-session`,
  buildSettingsUrl: (ctx) => `/${ctx.locale}/practice/algebraic-notation`,
  buildAverageTimeText: () => undefined,
  showSignUpBanner: false,
  labelOverrides: () => ({
    averageTime: undefined,
  }),
  extraCompleteProps: (ctx) => ({
    relatedModule: {
      href: '/learn/notation/algebraic-notation',
      icon: <ArticleIcon slug="algebraic-notation" />,
      title: ctx.t('viewArticle'),
      description: ctx.t('articleDescription'),
    },
  }),
});
