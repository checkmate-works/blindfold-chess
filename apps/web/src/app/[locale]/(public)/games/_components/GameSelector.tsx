'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import type { Game } from '@/lib/games/saved-game-types';

import { GameList } from './GameList';

type Props = {
  games: Game[];
  isProcessing: boolean;
  renderActions: (selectedGameIds: Set<string>) => ReactNode;
};

export function GameSelector({ games, isProcessing, renderActions }: Props) {
  const [selectedGameIds, setSelectedGameIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setSelectedGameIds((prev) => {
      const currentGameIds = new Set(games.map((g) => g.id));
      const filtered = new Set([...prev].filter((id) => currentGameIds.has(id)));
      if (filtered.size !== prev.size) return filtered;
      return prev;
    });
  }, [games]);

  const handleToggleGame = (gameId: string) => {
    const newSelection = new Set(selectedGameIds);
    if (newSelection.has(gameId)) {
      newSelection.delete(gameId);
    } else {
      newSelection.add(gameId);
    }
    setSelectedGameIds(newSelection);
  };

  const handleToggleAll = () => {
    if (areAllSelected) {
      setSelectedGameIds(new Set());
    } else {
      const allGameIds = new Set(games.map((g) => g.id));
      setSelectedGameIds(allGameIds);
    }
  };

  const areAllSelected = games.length > 0 && selectedGameIds.size === games.length;

  return (
    <div className="space-y-6">
      <GameList
        games={games}
        selectedGameIds={selectedGameIds}
        onToggleGame={handleToggleGame}
        isDisabled={isProcessing}
        onToggleAll={handleToggleAll}
        isAllSelected={areAllSelected}
      />

      {renderActions(selectedGameIds)}
    </div>
  );
}
