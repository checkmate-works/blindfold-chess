import type { ReactNode } from 'react';

import { Link } from '@/i18n/routing';
import { FaThumbtack } from 'react-icons/fa';
import { HiChevronRight } from 'react-icons/hi2';

type ListLinkContainerProps = {
  children: ReactNode;
};

export function ListLinkContainer({ children }: ListLinkContainerProps) {
  return <ul className="bg-card border border-border rounded-md overflow-hidden">{children}</ul>;
}

type ListLinkProps = {
  href: string;
  /** An emoji, or an icon element about 20px square (it sits in a `text-xl` box). */
  icon: ReactNode;
  title: string;
  /** A second, muted line under the title. */
  subtitle?: ReactNode;
  meta?: string;
  locale?: string;
  isPinned?: boolean;
  badge?: ReactNode;
  /**
   * Marks the row unread: a dot before the chevron, read out as this
   * (already translated) text. Leave it out for a row without a dot.
   */
  unreadLabel?: string;
};

export function ListLink({
  href,
  icon,
  title,
  subtitle,
  meta,
  locale,
  isPinned,
  badge,
  unreadLabel,
}: ListLinkProps) {
  return (
    <li className="border-b border-border last:border-b-0 hover:bg-muted transition-colors">
      <Link href={href} locale={locale} className="block px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-xl flex-shrink-0">{icon}</span>
          <div className="flex-1 min-w-0">
            <span className="text-foreground font-medium truncate block">{title}</span>
            {subtitle && (
              <span className="text-sm text-muted-foreground truncate block">{subtitle}</span>
            )}
          </div>
          {badge && (
            // `empty:hidden` collapses the chip when `badge` is a component
            // that decides for itself whether to render and returns null.
            // The `badge &&` guard above only sees that an element was
            // passed, so without this the padded chip would show as a tiny
            // empty pill whenever that component renders nothing.
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded flex-shrink-0 empty:hidden">
              {badge}
            </span>
          )}
          {isPinned && <FaThumbtack className="text-muted-foreground flex-shrink-0" />}
          {meta && <span className="text-xs text-muted-foreground flex-shrink-0">{meta}</span>}
          {unreadLabel && (
            <span className="relative flex-shrink-0">
              <span className="block h-2 w-2 rounded-full bg-link-primary" aria-hidden="true" />
              <span className="sr-only">{unreadLabel}</span>
            </span>
          )}
          <HiChevronRight aria-hidden="true" className="size-4 text-foreground/40 flex-shrink-0" />
        </div>
      </Link>
    </li>
  );
}
