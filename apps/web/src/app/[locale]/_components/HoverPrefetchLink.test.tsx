import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { HoverPrefetchIntlLink } from './HoverPrefetchIntlLink';
import { HoverPrefetchLink } from './HoverPrefetchLink';

// Surface the `prefetch` prop as a DOM attribute so the strategy Next would
// apply is assertable — that value is the whole point of this component.
vi.mock('next/link', () => ({
  default: ({
    href,
    prefetch,
    children,
    ...props
  }: {
    href: string;
    prefetch?: boolean | null;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} data-prefetch={String(prefetch)} {...props}>
      {children}
    </a>
  ),
}));

// Stands in for next-intl's Link: the locale prefix it adds is what tells the
// two components apart.
vi.mock('@/i18n/routing', () => ({
  Link: ({
    href,
    locale,
    prefetch,
    children,
    ...props
  }: {
    href: string;
    locale?: string;
    prefetch?: boolean | null;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={`/${locale}${href}`} data-prefetch={String(prefetch)} {...props}>
      {children}
    </a>
  ),
}));

describe('HoverPrefetchLink', () => {
  it('opts out of prefetching until the pointer shows intent', () => {
    render(<HoverPrefetchLink href="/en/practice">Practice</HoverPrefetchLink>);

    expect(screen.getByRole('link')).toHaveAttribute('data-prefetch', 'false');
  });

  it('restores the default strategy on hover', () => {
    render(<HoverPrefetchLink href="/en/practice">Practice</HoverPrefetchLink>);
    const link = screen.getByRole('link');

    fireEvent.mouseEnter(link);

    expect(link).toHaveAttribute('data-prefetch', 'null');
  });

  it('restores the default strategy on touch', () => {
    render(<HoverPrefetchLink href="/en/practice">Practice</HoverPrefetchLink>);
    const link = screen.getByRole('link');

    fireEvent.touchStart(link);

    expect(link).toHaveAttribute('data-prefetch', 'null');
  });

  it('still calls the pointer handlers a caller supplied', () => {
    const onMouseEnter = vi.fn();
    const onTouchStart = vi.fn();
    render(
      <HoverPrefetchLink
        href="/en/practice"
        onMouseEnter={onMouseEnter}
        onTouchStart={onTouchStart}
      >
        Practice
      </HoverPrefetchLink>
    );
    const link = screen.getByRole('link');

    fireEvent.mouseEnter(link);
    fireEvent.touchStart(link);

    expect(onMouseEnter).toHaveBeenCalledTimes(1);
    expect(onTouchStart).toHaveBeenCalledTimes(1);
  });
});

describe('HoverPrefetchIntlLink', () => {
  it('goes through the locale-aware Link without prefetching on render', () => {
    render(
      <HoverPrefetchIntlLink href="/chunks" locale="ja">
        Chunks
      </HoverPrefetchIntlLink>
    );
    const link = screen.getByRole('link');

    expect(link).toHaveAttribute('href', '/ja/chunks');
    expect(link).toHaveAttribute('data-prefetch', 'false');
  });

  it.each([
    ['hover', fireEvent.mouseEnter],
    ['touch', fireEvent.touchStart],
  ])('restores the default strategy on %s', (_name, showIntent) => {
    render(
      <HoverPrefetchIntlLink href="/chunks" locale="ja">
        Chunks
      </HoverPrefetchIntlLink>
    );
    const link = screen.getByRole('link');

    showIntent(link);

    expect(link).toHaveAttribute('data-prefetch', 'null');
  });
});
