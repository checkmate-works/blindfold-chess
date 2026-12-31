import type { ReactNode } from 'react';

import type { ServerTranslator } from '@/i18n/translator';
import { ChessPieceIcon } from '@blindfold-chess/icons';
import { LuBookOpen, LuClipboardList } from 'react-icons/lu';

/** One way to start an AI game. */
type GameStart = {
  readonly kind: 'standard' | 'position' | 'opening' | 'pgn';
  /** The setup page's path without the locale. */
  readonly href: string;
  readonly title: string;
  readonly description: string;
  readonly renderIcon: (size: number) => ReactNode;
};

/**
 * The ways to start an AI game, in the order they are listed: the standard
 * game, which most games are, then a set-up position, an opening, a PGN. The
 * new-game page (`/games/new`) and the dialog behind the "+" of the player's
 * games (`GamesTabs`) both list these, as the app's `NewGameSheet` does.
 *
 * @param t - a translator of the `newGame` namespace
 */
export function gameStarts(t: ServerTranslator): readonly GameStart[] {
  return [
    {
      kind: 'standard',
      href: '/games/new/standard',
      title: t('standardTitle'),
      description: t('standardDescription'),
      renderIcon: (size) => <ChessPieceIcon type="p" color="w" size={size} aria-hidden="true" />,
    },
    {
      kind: 'position',
      href: '/games/new/position',
      title: t('positionPageTitle'),
      description: t('positionPageDescription'),
      renderIcon: (size) => <ChessPieceIcon type="r" color="w" size={size} aria-hidden="true" />,
    },
    {
      kind: 'opening',
      href: '/games/new/opening',
      title: t('openingPageTitle'),
      description: t('openingPageDescription'),
      renderIcon: (size) => <LuBookOpen size={size} strokeWidth={1.5} aria-hidden="true" />,
    },
    {
      kind: 'pgn',
      href: '/games/new/pgn',
      title: t('pgnPageTitle'),
      description: t('pgnPageDescription'),
      renderIcon: (size) => <LuClipboardList size={size} strokeWidth={1.5} aria-hidden="true" />,
    },
  ];
}
