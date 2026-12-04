'use client';

import { useMemo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { parseAsString, useQueryState } from 'nuqs';

import { OPENING_CATEGORIES, classifyEcoCode } from '../_lib/categories';
import type { OpeningCategory } from '../_lib/categories';
import type { OpeningWithChildren } from '../_lib/queries';
import { OpeningsGrid } from './OpeningsGrid';

type Props = {
  openings: OpeningWithChildren[];
  locale: string;
};

export function OpeningsListByCategory({ openings, locale }: Props) {
  const nameT = useTranslations('topics.openings.names');
  const [category] = useQueryState('category', parseAsString.withDefault('open'));

  const currentCategory: OpeningCategory = OPENING_CATEGORIES.includes(category as OpeningCategory)
    ? (category as OpeningCategory)
    : 'open';

  const filteredOpenings = useMemo(
    () => openings.filter((o) => classifyEcoCode(o.ecoCode) === currentCategory),
    [openings, currentCategory]
  );

  return <OpeningsGrid openings={filteredOpenings} locale={locale} nameT={nameT} />;
}
