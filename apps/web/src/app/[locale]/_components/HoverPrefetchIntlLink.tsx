'use client';

import type { ComponentProps } from 'react';

import { Link } from '@/i18n/routing';

import { usePrefetchOnIntent } from './HoverPrefetchLink';

type Props = ComponentProps<typeof Link>;

/**
 * `HoverPrefetchLink` for a locale-relative `href`: it wraps the
 * `Link` of `@/i18n/routing`, which adds the locale prefix, and takes the same
 * `locale` prop.
 */
export function HoverPrefetchIntlLink({ onMouseEnter, onTouchStart, ...props }: Props) {
  return <Link {...props} {...usePrefetchOnIntent({ onMouseEnter, onTouchStart })} />;
}
