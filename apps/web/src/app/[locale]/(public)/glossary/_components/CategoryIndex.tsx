import { getTranslations } from 'next-intl/server';

import { IconTileCard } from '@/app/[locale]/_components/IconTileCard';

import { GlossaryCategoryIcon } from '../_lib/category-icons';
import { getCategoryCounts } from '../_lib/queries';
import { CATEGORY_STYLES, type GlossaryCategory } from '../_lib/types';

type Props = {
  currentCategory?: string;
  locale: string;
};

export async function CategoryIndex({ currentCategory, locale }: Props) {
  const t = await getTranslations({ locale, namespace: 'glossary' });
  const categoryCounts = await getCategoryCounts();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
      {(Object.keys(CATEGORY_STYLES) as GlossaryCategory[]).map((category) => {
        const count = categoryCounts[category] || 0;

        return (
          <IconTileCard
            key={category}
            href={`/${locale}/glossary/category/${category}`}
            active={currentCategory === category}
            icon={
              <GlossaryCategoryIcon category={category} size={24} className="text-foreground" />
            }
            // glossary.categories.<GlossaryCategory>: glossary.categories.tactics, glossary.categories.strategy, glossary.categories.endgame, glossary.categories.opening, glossary.categories.structure, glossary.categories.general, glossary.categories.principle (CATEGORY_STYLES keys)
            title={t(`categories.${category}`)}
            subtitle={
              <p className="text-sm text-muted-foreground">
                {count} {t('terms')}
              </p>
            }
          />
        );
      })}
    </div>
  );
}
