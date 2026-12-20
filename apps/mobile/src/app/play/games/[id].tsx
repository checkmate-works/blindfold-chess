import { useLocalSearchParams } from "expo-router";

import { Screen } from "../../../components";
import { GameReview } from "../../../features/game-history/GameReview";
import { useSavedGames } from "../../../features/game-history/useSavedGames";

/** One saved game, reviewed (`GameReview`), found by its id on the device. */
export default function SavedGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { games } = useSavedGames();
  const game = games?.find((g) => g.id === id);

  if (!game) {
    return <Screen edges={["bottom"]}>{null}</Screen>;
  }
  return <GameReview game={game} />;
}
