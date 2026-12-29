/**
 * Glossary Category (用語集カテゴリー, `/glossary/category/[category]`)
 *
 * @description
 * Lists the glossary terms of one category followed by the category index.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { SUPPORTED_LOCALES } from '@/config';
import { GLOSSARY_CATEGORIES, type GlossaryCategory } from '@blindfold-chess/features/glossary';

import { Divider, PagePanel, PageTitle, SectionTitle } from '@/app/[locale]/_components';
import { Breadcrumb } from '@/app/[locale]/_components/Breadcrumb';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { CategoryIndex } from '../../_components/CategoryIndex';
import { GlossaryTermList } from '../../_components/GlossaryTermList';
import { GlossaryCategoryIcon } from '../../_lib/category-icons';
import { getTermsByCategory } from '../../_lib/queries';

type Props = {
  params: Promise<{
    locale: Locale;
    category: string;
  }>;
};

const VALID_CATEGORIES: readonly string[] = GLOSSARY_CATEGORIES;

export function generateStaticParams(): { locale: Locale; category: string }[] {
  return SUPPORTED_LOCALES.flatMap((locale) =>
    VALID_CATEGORIES.map((category) => ({ locale, category }))
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, category } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'metadata.glossary.category' });

  // Get localized category name
  const categoryT = await getTranslations({ locale, namespace: 'glossary.categories' });
  const categoryName = categoryT(category);

  const title = t('title', { category: categoryName });
  const description = t('description', { category: categoryName });

  return {
    ...generateCanonicalMetadata({
      locale,
      path: `glossary/category/${category}`,
      title: title,
      description,
    }),
    title: resolveTitle(title, locale),
    description,
  };
}

export default async function GlossaryCategoryPage({ params }: Props) {
  const { locale, category } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'glossary' });

  if (!VALID_CATEGORIES.includes(category)) {
    notFound();
  }

  const filteredTerms = await getTermsByCategory(category, locale);

  return (
    <div className="space-y-8">
      <PageTitle className="flex justify-center items-center gap-3">
        <GlossaryCategoryIcon
          category={category as GlossaryCategory}
          size={36}
          className="text-muted-foreground"
        />
        {/* glossary.categories.<GlossaryCategory>: glossary.categories.tactics, glossary.categories.strategy, glossary.categories.endgame, glossary.categories.opening, glossary.categories.structure, glossary.categories.general, glossary.categories.principle (VALID_CATEGORIES = GLOSSARY_CATEGORIES; checked above) */}
        <span>{t(`categories.${category}`)}</span>
      </PageTitle>

      <PagePanel>
        <SectionTitle>{t('categoryPage.termsTitle')}</SectionTitle>

        <GlossaryTermList terms={filteredTerms} locale={locale} />

        <SectionTitle>{t('categoryPage.categoriesTitle')}</SectionTitle>

        <CategoryIndex locale={locale} currentCategory={category} />

        {/* Mirror `PageLayout`'s trailing block — see PageLayout.tsx. The page
            uses a custom-styled `<PageTitle>` (icon + label flex layout) that
            doesn't fit the standard `PageLayout` shape, so the chrome is kept
            inline here while still applying the same compact breadcrumb gap. */}
        <div className="!mt-4 space-y-4">
          <Divider />
          <Breadcrumb
            items={[
              { label: t('title'), href: '/glossary' },
              // glossary.categories.<GlossaryCategory>: glossary.categories.tactics, glossary.categories.strategy, glossary.categories.endgame, glossary.categories.opening, glossary.categories.structure, glossary.categories.general, glossary.categories.principle (VALID_CATEGORIES = GLOSSARY_CATEGORIES; checked above)
              { label: t(`categories.${category}`) },
            ]}
            locale={locale}
            density="compact"
          />
        </div>
      </PagePanel>
    </div>
  );
}
