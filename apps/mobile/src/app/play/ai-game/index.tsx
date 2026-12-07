import { useState } from "react";
import { View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  isBlackToMoveFromFen,
  validateFen,
} from "@blindfold-chess/features/chess-core";
import type { Side } from "@blindfold-chess/types";
import {
  gameRankGoal,
  goalSettingsMet,
} from "@blindfold-chess/features/dojo-journey";
import {
  type PerGamePreferences,
  pickPerGamePreferences,
} from "@blindfold-chess/features/game-preferences";

import {
  ListIcon,
  ListRow,
  ListSection,
  PracticeSetupScreen,
} from "../../../components";
import { FenBoard } from "../../../features/fen/components";
import {
  GameSettingsSection,
  RankGoalSheet,
  SettingsForm,
} from "../../../features/ai-game/components";
import { useDojoJourney } from "../../../features/dojo/use-dojo-journey";
import { useGameSettings } from "../../../features/ai-game/hooks";
import {
  hasRoomForNewGame,
  MAX_SAVED_GAMES,
} from "../../../features/game-history/game-history";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { encodeGamePrefsParam } from "../../../features/ai-game/lib/game-prefs-param";
import { playSettingsOf } from "../../../features/ai-game/lib/rank-evidence";
import { useGamePreferences } from "../../../lib/game-preferences";
import { spacing } from "../../../theme";

/**
 * What lies between the screen's edge and the starting-position board, on
 * both sides together: the scroll content's padding, the panel's 1px
 * border and the block's own padding.
 */
const START_BOARD_INSET = (spacing.lg + 1 + spacing.md) * 2;

/**
 * Setting up a game against the engine: the player's colour, the engine's
 * strength, and how blind the game is played.
 *
 * A game starts from the standard position, except one opened from a
 * guide's link card with `fen` (the web's `/games/new/position?fen=`): it
 * starts from that position, shown first, and the player takes the side to
 * move unless they pick the other. That colour is this game's only and is
 * not written to the saved settings. Setting up a position by hand, an
 * opening or a PGN stays on the web.
 *
 * Every way into a new game passes through here (the play tab, a guide's
 * link card, a finished game's Play Again), so this is where the device's
 * game limit stops one: with {@link MAX_SAVED_GAMES} kept, Start is off and
 * the screen opens on a row into the saved games, where one is deleted.
 * Resuming a saved game does not come here and is never stopped.
 *
 * The header's ribbon opens the next game rank's conditions
 * (`RankGoalSheet`): the dojo's rows name the requirement in one line, and
 * the details are given here, where the settings that meet them are chosen.
 * The ribbon itself says whether a win would count: filled and green once
 * the player is signed in and the settings meet every condition the setup
 * can decide (`goalSettingsMet`), an outline otherwise. Signed out it stays
 * an outline whatever the settings, since no win is counted then; what only
 * the game decides (1dan's peeks) does not hold it back.
 */
export default function AiGameSetup() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ fen?: string }>();
  const startingFen =
    params.fen && validateFen(params.fen) ? params.fen : undefined;
  const { settings, isLoaded, updateSettings } = useGameSettings();
  // A position's game starts with the player on the side to move.
  const [positionColor, setPositionColor] = useState<Side | null>(() =>
    startingFen ? sideToMove(startingFen) : null,
  );
  const playerColor = positionColor ?? settings.playerColor;
  const { preferences, isLoaded: preferencesLoaded } = useGamePreferences();
  const { games } = useSavedGames();
  const isFull = games !== null && !hasRoomForNewGame(games);

  // This game's preferences: the global ones, with whatever is changed on
  // this screen laid over them. The changes belong to the game being set up
  // and are not written back, so trying a harder rung for one game does not
  // move the player's defaults.
  const [gamePrefsEdits, setGamePrefsEdits] = useState<
    Partial<PerGamePreferences>
  >({});
  const gamePrefs = pickPerGamePreferences({
    ...preferences,
    ...gamePrefsEdits,
  });
  const changeGamePrefs = (updates: Partial<PerGamePreferences>) =>
    setGamePrefsEdits((edits) => ({ ...edits, ...updates }));

  // The next rank a won game can earn (1kyu, then 1dan), behind the header's
  // ribbon: what the game needs, checked against these settings. Left out
  // until the rank is known, and once both are held.
  const { highest, signedIn, rankKnown } = useDojoJourney();
  const rankGoal = rankKnown ? gameRankGoal(highest) : undefined;
  const [rankGoalOpen, setRankGoalOpen] = useState(false);
  const rankGoalMet =
    rankGoal !== undefined &&
    signedIn &&
    goalSettingsMet(rankGoal.requirement, playSettingsOf(gamePrefs), {
      startingFen,
    });

  const handleStart = () => {
    router.push({
      pathname: "/play/ai-game/session",
      params: {
        playerColor,
        skillLevel: settings.skillLevel.toString(),
        gamePrefs: encodeGamePrefsParam(gamePrefs),
        ...(startingFen ? { startingFen } : {}),
      },
    });
  };

  return (
    <PracticeSetupScreen
      isLoaded={isLoaded && preferencesLoaded && games !== null}
      startLabel={t("aiGame.setup.startGame")}
      onStart={handleStart}
      startDisabled={isFull}
      // Which engine the AI is: the web answers it in its FAQ, which the
      // app has no page for, so it is said where the opponent is chosen.
      helpPage={{
        title: t("aiGame.setup.engineHelp.title"),
        body: t("aiGame.setup.engineHelp.body"),
      }}
      headerAction={
        rankGoal
          ? {
              icon: rankGoalMet ? "ribbon" : "ribbon-outline",
              accessibilityLabel: t(
                rankGoalMet
                  ? "aiGame.rankGoal.openMet"
                  : "aiGame.rankGoal.open",
                { rank: t(`ranks.names.${rankGoal.rank}`) },
              ),
              onPress: () => setRankGoalOpen(true),
              testID: "ai-game-rank-goal",
              active: rankGoalMet,
            }
          : undefined
      }
    >
      <View style={styles.container}>
        {isFull && (
          <ListSection
            title={t("gameHistory.limitTitle")}
            footer={t("gameHistory.limitMessage", { max: MAX_SAVED_GAMES })}
          >
            <ListRow
              title={t("gameHistory.manageGames")}
              leading={<ListIcon ionicon="trash-outline" />}
              onPress={() => router.push("/play/games")}
              testID="game-limit-manage"
            />
          </ListSection>
        )}
        {startingFen && (
          <ListSection title={t("aiGame.setup.startingPosition")}>
            <View style={styles.startBoard} testID="starting-position">
              <FenBoard
                fen={startingFen}
                flipped={playerColor === "black"}
                maxSize={280}
                horizontalInset={START_BOARD_INSET}
              />
            </View>
          </ListSection>
        )}
        <SettingsForm
          playerColor={playerColor}
          skillLevel={settings.skillLevel}
          onUpdatePlayerColor={(color) =>
            startingFen
              ? setPositionColor(color)
              : updateSettings({ playerColor: color })
          }
          onUpdateSkillLevel={(skillLevel) => updateSettings({ skillLevel })}
        />
        <GameSettingsSection
          preferences={gamePrefs}
          playerColor={playerColor}
          startingFen={startingFen}
          onChange={changeGamePrefs}
        />
      </View>
      {rankGoal && (
        <RankGoalSheet
          visible={rankGoalOpen}
          onClose={() => setRankGoalOpen(false)}
          goal={rankGoal}
          preferences={gamePrefs}
          startingFen={startingFen}
          signedIn={signedIn}
          onApply={changeGamePrefs}
        />
      )}
    </PracticeSetupScreen>
  );
}

function sideToMove(fen: string): Side {
  return isBlackToMoveFromFen(fen) ? "black" : "white";
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  startBoard: {
    padding: spacing.md,
    alignItems: "center",
  },
});
