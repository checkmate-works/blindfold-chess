import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { ChessPieceIcon } from "@blindfold-chess/icons";

import { Button, Card, SkeletonBlock, SkeletonText } from "../../components";
import {
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { playedMoveCount } from "../ai-game/lib/start-params";
import { isInProgress, type SavedGame } from "./game-history";
import { SideMark } from "./SideMark";
import { useSavedGames } from "./useSavedGames";

const DETAIL_LINE = 20;

/**
 * Home's way back into the game against the engine left last, at the top of
 * the screen, with the parts of the web's card of the same name: the title
 * and "All games", then the latest game in progress with Resume and New
 * game, or the button that starts one when none is in progress.
 *
 * @description
 * The latest is the first in progress of the stored order, which every save
 * keeps newest first. A finished game played since does not hide it.
 *
 * The card is there whether or not a game is in progress, so the timeline
 * under it does not jump by a whole card when a game ends. Until the app's
 * first read of the saved games, which the play tab's badge starts with the
 * app, it holds its room with the shape of a game in progress.
 *
 * "All games" opens the play tab on the player's own games, where the "+", the
 * order and the published games are too, as the web's link opens `/games`. It
 * used to push the full list (`/play/games`), which looked like the tab
 * without being it.
 *
 * It names no engine, where the web draws the engine's logo: the app plays
 * Stockfish only.
 *
 * `edgeToEdge` is for a member's home, whose timeline runs across the screen
 * in no panel: the card is then drawn as the timeline's items are, with a
 * line under it. Otherwise it is a panel, as the cards beside it are.
 */
export function VsAiCard({ edgeToEdge }: { edgeToEdge: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { games } = useSavedGames();

  const body = (
    <>
      <View style={styles.header}>
        <View style={styles.title}>
          <ChessPieceIcon type="p" color="w" size={20} />
          <Text
            accessibilityRole="header"
            style={[styles.titleText, { color: colors.foreground }]}
          >
            {t("home.vsAi.title")}
          </Text>
        </View>
        <Button
          title={t("home.vsAi.allGames")}
          variant="ghost"
          size="sm"
          style={styles.allGames}
          onPress={() => router.navigate("/play?side=mine")}
          testID="home-all-games"
        />
      </View>
      <LatestGame games={games} />
    </>
  );

  return edgeToEdge ? (
    <View
      testID="home-vs-ai"
      style={[styles.edgeToEdge, { borderBottomColor: colors.border }]}
    >
      {body}
    </View>
  ) : (
    <Card style={styles.panel}>{body}</Card>
  );
}

function LatestGame({ games }: { games: readonly SavedGame[] | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();

  if (games === null) {
    return (
      <View style={styles.game} testID="home-vs-ai-skeleton">
        <SkeletonText width={160} lineHeight={DETAIL_LINE} />
        <View style={styles.actions}>
          <SkeletonBlock
            height={touchTarget.actionSize}
            style={styles.action}
          />
          <SkeletonBlock
            height={touchTarget.actionSize}
            style={styles.action}
          />
        </View>
      </View>
    );
  }

  const newGame = () => router.push("/play/ai-game");
  const latest = games.find(isInProgress);
  if (!latest) {
    return (
      <Button
        title={t("home.vsAi.startGame")}
        icon="add"
        size="sm"
        fullWidth
        onPress={newGame}
        testID="home-start-game"
      />
    );
  }

  const detail = t("home.vsAi.detail", {
    level: latest.skillLevel,
    moves: playedMoveCount({
      total: latest.moves.length,
      setupPlies: latest.setupPlies,
    }),
  });
  // gameHistory.side.{white,black}
  const side = t(`gameHistory.side.${latest.playerColor}`);
  return (
    <View style={styles.game}>
      <View
        accessible
        accessibilityLabel={`${t("home.vsAi.recent")}, ${side}, ${detail}`}
        style={styles.detail}
      >
        <Text style={[styles.recent, { color: colors.mutedForeground }]}>
          {t("home.vsAi.recent")}
        </Text>
        <SideMark side={latest.playerColor} />
        <Text style={[styles.detailText, { color: colors.mutedForeground }]}>
          {detail}
        </Text>
      </View>
      <View style={styles.actions}>
        <Button
          title={t("home.vsAi.resume")}
          icon="play"
          size="sm"
          style={styles.action}
          onPress={() =>
            router.push({
              pathname: "/play/ai-game/session",
              params: { resume: latest.id },
            })
          }
          testID="home-resume-game"
        />
        <Button
          title={t("home.vsAi.newGame")}
          icon="add"
          variant="secondary"
          size="sm"
          style={styles.action}
          onPress={newGame}
          testID="home-new-game"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  edgeToEdge: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    gap: spacing.xs,
  },
  panel: {
    paddingTop: spacing.xs,
    gap: spacing.xs,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: spacing.sm,
  },
  title: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  titleText: {
    fontSize: fontSize.md,
    lineHeight: 24,
    fontWeight: fontWeight.semibold,
  },
  // The label, not the button's box, ends where the buttons below end.
  allGames: {
    paddingHorizontal: 0,
  },
  game: {
    gap: 12,
  },
  detail: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  recent: {
    fontSize: fontSize.xs,
    lineHeight: DETAIL_LINE,
  },
  detailText: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    lineHeight: DETAIL_LINE,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  // Less side padding than a button's own, so that "Nueva partida" stays on
  // one line in the panel of a 375pt phone.
  action: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
});
