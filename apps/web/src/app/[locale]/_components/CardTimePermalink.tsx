'use client';

import type { ComponentProps } from 'react';

import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { CARD_PERMALINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { HoverPrefetchIntlLink } from './HoverPrefetchIntlLink';

type Props = {
  href: ComponentProps<typeof HoverPrefetchIntlLink>['href'];
  locale: string;
  /** A `Date`, or the ISO string a feed item carries. */
  createdAt: Date | string;
  justNowLabel: string;
  'aria-label'?: string;
};

/** A card's age ("2 days ago") as the link to what the card shows. */
export function CardTimePermalink({
  href,
  locale,
  createdAt,
  justNowLabel,
  'aria-label': ariaLabel,
}: Props) {
  const date = new Date(createdAt);
  return (
    <HoverPrefetchIntlLink
      href={href}
      locale={locale}
      className={CARD_PERMALINK_CLASSES}
      aria-label={ariaLabel}
    >
      <time dateTime={date.toISOString()}>{formatRelativeTime(date, locale, justNowLabel)}</time>
    </HoverPrefetchIntlLink>
  );
}
