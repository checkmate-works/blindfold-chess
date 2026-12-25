import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { Screen } from "../../../components";
import { SquarePickerBoard } from "../../../features/topics/SquarePickerBoard";
import {
  TopicPostOverlays,
  useTopicPostsController,
} from "../../../features/topics/TopicPostsList";
import {
  TopicPostsSection,
  useTopicPostsSection,
} from "../../../features/topics/TopicPostsSection";
import { isSquareName } from "../../../features/topics/topics-api";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { fontSize, spacing, useTheme } from "../../../theme";

/** The widest the picture of where the square is gets, in points. */
const LOCATOR_BOARD_SIZE = 240;

/**
 * Square topic (マス目のトピック, the web's `/topics/squares/<square>`): what
 * members wrote about one square of the board. Pushed on the root stack
 * from the topics screen's board, a post's page or a notification.
 *
 * @description
 * A board with the square tinted shows where it is, then the square's
 * posts (`TopicPostsSection`): a row to write one, the order, the rows.
 * The board is open to everyone; the posts are for a signed-in member with
 * a username, and anyone else is offered an account in their place. A name
 * that is not a square reads "not available" without asking the server.
 */
export default function SquareTopicScreen() {
  const { square = "" } = useLocalSearchParams<{ square: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const valid = isSquareName(square);
  const controller = useTopicPostsController();
  const section = useTopicPostsSection("squares", valid ? square : "");
  const pullToRefresh = usePullToRefresh(section.list.reload);
  const gone = !valid || section.list.state.status === "notFound";

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          title: valid
            ? t("topics.squareTopic", { square })
            : t("topics.title"),
        }}
      />
      {gone ? (
        <View style={styles.center}>
          <Text
            style={[styles.message, { color: colors.foreground }]}
            testID="topic-message"
          >
            {t("topics.notFound")}
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl {...pullToRefresh} />}
        >
          <SquarePickerBoard selected={square} maxSize={LOCATOR_BOARD_SIZE} />
          <TopicPostsSection
            list={section.list}
            sort={section.sort}
            onSort={section.setSort}
            controller={controller}
            topicKind="squares"
            topicKey={square}
            topicLabel={square}
          />
        </ScrollView>
      )}
      <TopicPostOverlays
        controller={controller}
        onChanged={() => void section.list.reload()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  message: {
    fontSize: fontSize.md,
    textAlign: "center",
  },
});
