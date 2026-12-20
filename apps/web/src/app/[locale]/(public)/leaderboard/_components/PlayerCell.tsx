'use client';

import Image from 'next/image';
import Link from 'next/link';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { resolveAuthorName } from '@/lib/users/display-name';

type PlayerInfo = {
  /** `null` for a player whose profile is private: drawn anonymous, unlinked. */
  username: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
};

type Props = {
  row: PlayerInfo;
  locale: string;
  /** A line under the name (a score row's "3 wrong · 1:15"). */
  details?: string;
};

export function PlayerCell({ row, locale, details }: Props) {
  const tCommon = useTranslations('Common');
  const name = resolveAuthorName(row, { fallback: tCommon('anonymousUser') });

  const body = (
    <>
      {row.avatarUrl ? (
        <Image
          src={row.avatarUrl}
          alt={name}
          width={36}
          height={36}
          className="rounded-full object-cover h-9 w-9 flex-shrink-0 ring-1 ring-border"
          // Pre-resized to 256×256 WebP at upload; bypass Vercel optimization.
          unoptimized
        />
      ) : (
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground flex-shrink-0 ring-1 ring-border">
          <span className="text-sm font-semibold">{name.charAt(0).toUpperCase()}</span>
        </div>
      )}
      <div className="min-w-0">
        <span className="text-sm font-medium text-foreground truncate block group-hover:text-link-primary transition-colors">
          {name}
        </span>
        {details && (
          <span className="block truncate text-xs text-muted-foreground tabular-nums">
            {details}
          </span>
        )}
      </div>
    </>
  );

  if (!row.username) {
    return <div className="flex items-center gap-3 min-w-0">{body}</div>;
  }

  return (
    <Link href={`/${locale}/u/${row.username}`} className="flex items-center gap-3 min-w-0 group">
      {body}
    </Link>
  );
}
