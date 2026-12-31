import { getTranslations } from 'next-intl/server';

import type { IconType } from 'react-icons';
import { FaGamepad, FaGlobe } from 'react-icons/fa';

import { ListIcon, ListRow, ListSection } from '@/app/[locale]/_components/AppList';
import { LinkTabs } from '@/app/[locale]/_components/LinkTabs';
import type { LinkTabItem } from '@/app/[locale]/_components/LinkTabs';
import { ListCreateChooser } from '@/app/[locale]/_components/ListCreateChooser';
import type { Locale } from '@/app/[locale]/_lib/types';

import { gameStarts } from '../new/_lib/game-starts';
import { PublishExistingGameButton } from '../shared/_components/PublishExistingGameButton';

export type GamesTabKey = 'mine' | 'shared';

type Props = {
  /** Which tab is the current page (rendered highlighted). */
  active: GamesTabKey;
  locale: Locale;
};

/**
 * Shared tab nav for the two games list surfaces: the player's own
 * device-local game history (`/games`) and the public community gallery
 * (`/games/shared`). Centralizes the labels / icons / destinations in one
 * place so both pages render an identical row and only pass which tab is
 * `active` — the same convention as {@link TopicTabs}.
 *
 * With them comes the control that adds to the list shown, floating on a phone
 * and at the right end of the tab row from `md` on: a new game on the player's
 * own tab, publishing a finished one on the community's
 * (`PublishExistingGameButton`). Since the two stand in the same place, only
 * the new game is a "+"; publishing has the share mark, so that one is not
 * pressed for the other. The new game opens the ways to start one, a bottom
 * sheet on a phone as in the app (`NewGameSheet`) and a centered dialog on a
 * wider screen. It stays enabled at the device's game limit, because every
 * page it leads to says why no game can be started and how to make room.
 *
 * Async Server Component (reads translations) — import directly, never via the
 * `_components` barrel, to keep it out of client bundles.
 */
export async function GamesTabs({ active, locale }: Props) {
  const [t, tList, tNewGame] = await Promise.all([
    getTranslations({ locale, namespace: 'gamesPage.tabs' }),
    getTranslations({ locale, namespace: 'home.gameList' }),
    getTranslations({ locale, namespace: 'newGame' }),
  ]);

  const items: LinkTabItem[] = [
    { value: 'mine', label: <TabLabel icon={FaGamepad} text={t('mine')} />, href: '/games' },
    {
      value: 'shared',
      label: <TabLabel icon={FaGlobe} text={t('shared')} />,
      href: '/games/shared',
    },
  ];

  return (
    <div className="relative">
      <LinkTabs
        items={items}
        activeValue={active}
        locale={locale}
        aria-label={t('label')}
        variant="underline"
      />
      {active === 'mine' ? (
        <ListCreateChooser
          label={tList('newGame')}
          text={tList('newGame')}
          tourId="games-new-button"
        >
          <ListSection>
            {gameStarts(tNewGame).map(({ kind, href, title, description, renderIcon }) => (
              <ListRow
                key={kind}
                href={`/${locale}${href}`}
                leading={<ListIcon>{renderIcon(18)}</ListIcon>}
                title={title}
                subtitle={description}
                testId={`new-game-${kind}`}
              />
            ))}
          </ListSection>
        </ListCreateChooser>
      ) : (
        <PublishExistingGameButton locale={locale} />
      )}
    </div>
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
