/**
 * FAQ (よくある質問, `/faq`)
 *
 * @description
 * Accordion of frequently asked questions with FAQPage JSON-LD, including the Exp module-weight and accuracy-bonus tables derived from the scoring constants.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { Link } from '@/i18n/routing';
import {
  EXP_WEIGHT_TABLE_ORDER,
  MISS_BONUS_TABLE_ROWS,
  formatMultiplier,
  getModuleWeight,
} from '@blindfold-chess/features/exp';

import { JsonLd, generateFAQPageSchema } from '@/lib/seo/jsonld';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

import { FAQClient } from './_components/FAQClient';
import type { FAQItem } from './_lib/types';

export const generateStaticParams = generateLocaleStaticParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'faq', path: 'faq' });
}

export default async function FAQPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'faq' });

  // Plain text answers for JSON-LD (strip XML-like tags for plain text)
  const stripTags = (text: string) => text.replace(/<[^>]+>([^<]*)<\/[^>]+>/g, '$1');

  const faqSchemaItems = [
    {
      question: t('items.invalidMove.question'),
      answer: stripTags(t.raw('items.invalidMove.answer')),
    },
    {
      question: t('items.ads.question'),
      answer: stripTags(t.raw('items.ads.answer')),
    },
    {
      question: t('items.chessEngine.question'),
      answer: t('items.chessEngine.answer'),
    },
    {
      question: t('items.expSystem.question'),
      answer: stripTags(t.raw('items.expSystem.answer')),
    },
  ];

  const faqItems: FAQItem[] = [
    {
      id: 'invalid-move',
      question: t('items.invalidMove.question'),
      answer: t.rich('items.invalidMove.answer', {
        settingsLink: (chunks) => (
          <Link
            href="/preferences?tab=game"
            locale={locale}
            className="text-foreground underline hover:opacity-80 transition-colors"
          >
            {chunks}
          </Link>
        ),
      }),
    },
    {
      id: 'ads',
      question: t('items.ads.question'),
      answer: t.rich('items.ads.answer', {
        affiliateLink: (chunks) => (
          <Link
            href="/affiliate-disclosure"
            locale={locale}
            className="text-foreground underline hover:opacity-80 transition-colors"
          >
            {chunks}
          </Link>
        ),
      }),
    },
    {
      id: 'chess-engine',
      question: t('items.chessEngine.question'),
      answer: t('items.chessEngine.answer'),
    },
    {
      id: 'exp-system',
      question: t('items.expSystem.question'),
      answer: (
        <div className="space-y-4">
          <p>{t('items.expSystem.answer')}</p>

          {/* Module Weights */}
          <h3 className="font-medium text-foreground">{t('items.expSystem.moduleWeightTitle')}</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left text-muted-foreground font-medium py-1.5 px-2">
                  {t('items.expSystem.headerModule')}
                </th>
                <th className="text-left text-muted-foreground font-medium py-1.5 px-2">
                  {t('items.expSystem.headerWeight')}
                </th>
              </tr>
            </thead>
            <tbody>
              {EXP_WEIGHT_TABLE_ORDER.map((key) => (
                <tr key={key} className="border-b border-border">
                  {/* faq.items.expSystem.modules.<EXP_WEIGHT_TABLE_ORDER[number]>: faq.items.expSystem.modules.coordinate_quiz, faq.items.expSystem.modules.square_colors, faq.items.expSystem.modules.legal_moves, faq.items.expSystem.modules.board_symmetry, faq.items.expSystem.modules.position_memory, faq.items.expSystem.modules.diagonal_quiz, faq.items.expSystem.modules.route_planner (EXP_WEIGHT_TABLE_ORDER) */}
                  <td className="py-1.5 px-2">{t(`items.expSystem.modules.${key}`)}</td>
                  <td className="py-1.5 px-2">{getModuleWeight(key).toString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Accuracy Bonus */}
          <h3 className="font-medium text-foreground">{t('items.expSystem.accuracyBonusTitle')}</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left text-muted-foreground font-medium py-1.5 px-2">
                  {t('items.expSystem.headerAccuracy')}
                </th>
                <th className="text-left text-muted-foreground font-medium py-1.5 px-2">
                  {t('items.expSystem.headerMultiplier')}
                </th>
              </tr>
            </thead>
            <tbody>
              {MISS_BONUS_TABLE_ROWS.map(({ misses, multiplier }) => {
                // Miss-count labels carry a per-locale annotation ("0 (Perfect)",
                // "3 (Burst)") that a bare number cannot express, so they stay in
                // the messages. A rung added ahead of its translation falls back
                // to the plain count rather than rendering an undefined key.
                const labelKey = `items.expSystem.misses${misses}`;
                return (
                  <tr key={misses} className="border-b border-border">
                    <td className="py-1.5 px-2">
                      {t.has(labelKey) ? t(labelKey) : misses.toString()}
                    </td>
                    <td className="py-1.5 px-2">{formatMultiplier(multiplier)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ),
    },
  ];

  return (
    <>
      {/* NOTE: FAQPage rich results are limited to government/healthcare sites since Aug 2023.
          Keeping schema for semantic markup purposes, but no rich result expected. */}
      <JsonLd data={generateFAQPageSchema(faqSchemaItems)} />
      <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
        <SectionTitle>{t('title')}</SectionTitle>
        <FAQClient items={faqItems} />
      </PageLayout>
    </>
  );
}
