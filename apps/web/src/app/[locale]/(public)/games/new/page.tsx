/**
 * New Game Menu (新規ゲーム, `/games/new`)
 *
 * @description
 * Menu of the four ways to start an AI game (standard, custom position, opening, PGN import), behind the game-limit check.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ChessPieceIcon } from '@blindfold-chess/icons';
import { LuBookOpen, LuClipboardList } from 'react-icons/lu';

import { CardLink, PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { Locale } from '@/app/[locale]/_lib/types';

import { GameLimitCheck } from './_components/GameLimitCheck';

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
  const t = await getTranslations({ locale });
  const tGames = await getTranslations({ locale, namespace: 'gamesPage' });

  return (
    <PageLayout
      title={t('newGame.title')}
      locale={locale}
      breadcrumb={[{ label: tGames('pageTitle'), href: '/games' }, { label: t('newGame.title') }]}
    >
      <SectionTitle>{t('newGame.selectTitle')}</SectionTitle>
      <GameLimitCheck locale={locale}>
        <div className="grid grid-cols-1 gap-4">
          <CardLink
            href="/games/new/standard"
            locale={locale}
            icon={<ChessPieceIcon type="p" color="w" size={24} aria-hidden="true" />}
            title={t('newGame.standardTitle')}
            description={t('newGame.standardDescription')}
          />
          <CardLink
            href="/games/new/position"
            locale={locale}
            icon={<ChessPieceIcon type="r" color="w" size={24} aria-hidden="true" />}
            title={t('newGame.positionPageTitle')}
            description={t('newGame.positionPageDescription')}
          />
          <CardLink
            href="/games/new/opening"
            locale={locale}
            icon={
              <LuBookOpen size={24} strokeWidth={1.5} className="text-primary" aria-hidden="true" />
            }
            title={t('newGame.openingPageTitle')}
            description={t('newGame.openingPageDescription')}
          />
          <CardLink
            href="/games/new/pgn"
            locale={locale}
            icon={
              <LuClipboardList
                size={24}
                strokeWidth={1.5}
                className="text-primary"
                aria-hidden="true"
              />
            }
            title={t('newGame.pgnPageTitle')}
            description={t('newGame.pgnPageDescription')}
          />
        </div>
      </GameLimitCheck>
    </PageLayout>
  );
}
