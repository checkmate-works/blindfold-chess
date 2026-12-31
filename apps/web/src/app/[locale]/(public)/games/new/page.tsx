/**
 * New Game Menu (新規ゲーム, `/games/new`)
 *
 * @description
 * Menu of the four ways to start an AI game (standard, custom position, opening, PGN import), behind the game-limit check.
 * The "+" of the player's games and the home page's AI card offer the same four in a
 * dialog (`GameStartList`); this page is where links from elsewhere lead.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { CardLink, PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { Locale } from '@/app/[locale]/_lib/types';

import { GameLimitCheck } from './_components/GameLimitCheck';
import { gameStarts } from './_lib/game-starts';

type Props = {
  params: Promise<{
    locale: Locale;
  }>;
};

export const generateStaticParams = generateLocaleStaticParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'metadata.newGame', path: 'games/new' });
}

export default async function NewGamePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tNewGame = await getTranslations({ locale, namespace: 'newGame' });
  const tGames = await getTranslations({ locale, namespace: 'gamesPage' });

  return (
    <PageLayout
      title={tNewGame('title')}
      locale={locale}
      breadcrumb={[{ label: tGames('pageTitle'), href: '/games' }, { label: tNewGame('title') }]}
    >
      <SectionTitle>{tNewGame('selectTitle')}</SectionTitle>
      <GameLimitCheck locale={locale}>
        <div className="grid grid-cols-1 gap-4">
          {gameStarts(tNewGame).map(({ kind, href, title, description, renderIcon }) => (
            <CardLink
              key={kind}
              href={href}
              locale={locale}
              icon={<span className="block text-primary">{renderIcon(24)}</span>}
              title={title}
              description={description}
            />
          ))}
        </div>
      </GameLimitCheck>
    </PageLayout>
  );
}
