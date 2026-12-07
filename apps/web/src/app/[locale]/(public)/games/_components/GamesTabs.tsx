import { getTranslations } from 'next-intl/server';

import type { IconType } from 'react-icons';
import { FaGamepad, FaGlobe } from 'react-icons/fa';

import { LinkTabs } from '@/app/[locale]/_components/LinkTabs';
import type { LinkTabItem } from '@/app/[locale]/_components/LinkTabs';

export type GamesTabKey = 'mine' | 'shared';

type Props = {
  /** Which tab is the current page (rendered highlighted). */
  active: GamesTabKey;
  locale: string;
};

/**
 * Shared tab nav for the two games list surfaces: the player's own
 * device-local game history (`/games`) and the public community gallery
 * (`/games/shared`). Centralizes the labels / icons / destinations in one
 * place so both pages render an identical row and only pass which tab is
 * `active` — the same convention as {@link TopicTabs}.
 *
 * Async Server Component (reads translations) — import directly, never via the
 * `_components` barrel, to keep it out of client bundles.
 */
export async function GamesTabs({ active, locale }: Props) {
  const t = await getTranslations({ locale, namespace: 'gamesPage.tabs' });

  const items: LinkTabItem[] = [
    { value: 'mine', label: <TabLabel icon={FaGamepad} text={t('mine')} />, href: '/games' },
    {
      value: 'shared',
      label: <TabLabel icon={FaGlobe} text={t('shared')} />,
      href: '/games/shared',
    },
  ];

  return (
    <LinkTabs
      items={items}
      activeValue={active}
      locale={locale}
      aria-label={t('label')}
      variant="underline"
    />
  );
}

function TabLabel({ icon: Icon, text }: { icon: IconType; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {text}
    </span>
  );
}
