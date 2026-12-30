'use client';

import { useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { playedPlies } from '@blindfold-chess/features/game-record';
import { FaPlus, FaShareAlt } from 'react-icons/fa';

import { LocalStorageGameRepository } from '@/lib/games/local-storage-repository';
import type { Game } from '@/lib/games/saved-game-types';
import { getSharedGame } from '@/lib/games/shared-game-store';

import { GameListItemBase } from '@/app/[locale]/_components/GameListItemBase';
import {
  LIST_CREATE_TRIGGER_CLASSES,
  ListCreateTriggerContent,
} from '@/app/[locale]/_components/ListCreateTrigger';
import { Modal } from '@/app/[locale]/_components/Modal';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = { locale: Locale };

/**
 * Shared-gallery entry point for publishing an already-finished game.
 *
 * The create control of the community's tab (`GamesTabs`): floating on a phone,
 * at the right end of the tab row from `md` on. It opens a picker of this browser's finished,
 * not-yet-published games (localStorage). Picking one routes to the existing
 * publish form (`/games/shared/new?gameId=…`) so title/description entry and
 * the `publishGameAction` flow are reused unchanged. With nothing to publish it
 * says so and offers a new game instead.
 *
 * "Eligible" = finished (`status !== 'in_progress'`), with at least one move
 * played in it (`playedPlies`: a game resigned right after its opening was set
 * up has nothing to show, and the server refuses it), AND not already
 * published from this browser (`getSharedGame(id) === null`).
 */
export function PublishExistingGameButton({ locale }: Props) {
  const t = useTranslations('sharedGames');
  const tHome = useTranslations('home.gameList');
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  // null = still loading the localStorage list; array = loaded (possibly empty).
  const [games, setGames] = useState<Game[] | null>(null);

  const handleOpen = async () => {
    setIsOpen(true);
    setGames(null);
    try {
      const all = await new LocalStorageGameRepository().loadAllSorted('lastPlayed', 'desc');
      setGames(
        all.filter(
          (g) => g.status !== 'in_progress' && playedPlies(g) > 0 && getSharedGame(g.id) === null
        )
      );
    } catch {
      setGames([]);
    }
  };

  const handleSelect = (gameId: string) => {
    setIsOpen(false);
    router.push(`/${locale}/games/shared/new?gameId=${gameId}`);
  };

  return (
    <>
      <button
        type="button"
        aria-label={t('list.publishExisting')}
        aria-haspopup="dialog"
        className={LIST_CREATE_TRIGGER_CLASSES}
        onClick={handleOpen}
      >
        <ListCreateTriggerContent text={t('list.publishExisting')} icon={FaShareAlt} />
      </button>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={t('publishPicker.title')}
        maxWidth="max-w-lg"
        trapFocus
        sheetOnMobile
      >
        {games === null ? (
          <p className="text-muted-foreground py-8 text-center">{t('new.loading')}</p>
        ) : games.length === 0 ? (
          <div className="text-center">
            <p className="text-muted-foreground">{t('publishPicker.empty')}</p>
            <Link href={`/${locale}/games/new`} className="mt-4 block">
              <Button
                variant="primary"
                size="lg"
                icon={<FaPlus className="h-5 w-5" />}
                className="w-full touch-manipulation"
              >
                {tHome('newGame')}
              </Button>
            </Link>
          </div>
        ) : (
          <div className="bg-card overflow-hidden rounded-md border border-border">
            <ul>
              {games.map((game) => (
                <li key={game.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => handleSelect(game.id)}
                    className="hover:bg-muted w-full cursor-pointer text-left transition-colors"
                  >
                    <GameListItemBase game={game} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </>
  );
}
