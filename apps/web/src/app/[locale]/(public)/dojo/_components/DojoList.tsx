import type { ReactNode } from 'react';

import Link from 'next/link';

import { HiChevronRight } from 'react-icons/hi2';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

/**
 * The dojo's grouped lists (the next goal's requirements, the road to black
 * belt), drawn as the app draws its `ListSection`: a bold title over one
 * bordered panel whose rows are split by hairlines.
 */
export function DojoListSection({
  title,
  children,
  tourId,
}: {
  title: string;
  children: ReactNode;
  /** The `data-tour-id` the dojo's help tour lights this section up by. */
  tourId?: string;
}) {
  return (
    <section className="space-y-3" data-tour-id={tourId}>
      <h2 className="text-lg font-bold text-foreground">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {children}
      </ul>
    </section>
  );
}

/**
 * One row of a {@link DojoListSection}, a link as a whole: the leading
 * picture, the title with a line under it, an optional value (a rank's
 * standing) and an optional trailing mark (the done mark), then the chevron.
 */
export function DojoListRow({
  href,
  leading,
  title,
  subtitle,
  value,
  trailing,
  ariaLabel,
  testId,
}: {
  href: string;
  leading: ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  trailing?: ReactNode;
  ariaLabel?: string;
  testId?: string;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-label={ariaLabel}
        data-testid={testId}
        className={`flex min-h-13 items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted ${FOCUS_RING_CLASSES}`}
      >
        {leading}
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block text-[15px] font-semibold text-foreground">{title}</span>
          {subtitle && (
            <span className="block text-[13px] leading-[18px] text-muted-foreground">
              {subtitle}
            </span>
          )}
        </span>
        {value && (
          <span className="max-w-[45%] shrink text-right text-[15px] text-muted-foreground">
            {value}
          </span>
        )}
        {trailing}
        <HiChevronRight aria-hidden="true" className="size-4 shrink-0 text-foreground/40" />
      </Link>
    </li>
  );
}

/** The rounded square tile at a row's leading edge, holding one icon. */
export function DojoListIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground"
    >
      {children}
    </span>
  );
}
