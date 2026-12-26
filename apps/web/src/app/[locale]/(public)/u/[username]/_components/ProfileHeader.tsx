import type { ReactNode } from 'react';

import { resolveAuthorName } from '@/lib/users/display-name';

import { UserAvatar } from '@/app/[locale]/_components';
import { SupporterBadge } from '@/app/[locale]/_components/SupporterBadge';

import { CountryFlag } from './CountryFlag';

type Props = {
  avatarUrl: string | null;
  username: string;
  displayName: string | null;
  flair: string | null;
  country: string | null;
  supporterBadgeShape: string | null;
  supporterBadgeColor: string | null;
  locale: string;
  /** Right-aligned action(s). Pass leaf elements; the wrapper handles flex layout — do not pre-style with width/grow utilities. */
  action: ReactNode;
};

export function ProfileHeader({
  avatarUrl,
  username,
  displayName,
  flair,
  country,
  supporterBadgeShape,
  supporterBadgeColor,
  locale,
  action,
}: Props) {
  const altText = resolveAuthorName({ displayName }, { fallback: username });

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex items-center gap-4 min-w-0">
        <UserAvatar
          profileHref={null}
          avatarUrl={avatarUrl}
          displayName={altText}
          locale={locale}
          size="lg"
          showName={false}
        />
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight break-words">
            {displayName}
            <SupporterBadge
              shape={supporterBadgeShape}
              color={supporterBadgeColor}
              size={18}
              className="ml-2 align-[-0.1em]"
            />
            {flair && <span className="ml-2">{flair}</span>}
            {country && <CountryFlag code={country} locale={locale} className="ml-2" />}
          </h1>
          <p className="text-muted-foreground mt-1">@{username}</p>
        </div>
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0 sm:flex-row sm:items-center sm:gap-2">
        {action}
      </div>
    </div>
  );
}
