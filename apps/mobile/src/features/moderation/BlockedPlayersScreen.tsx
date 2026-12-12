import { useCallback, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  Button,
  ListRow,
  ListSection,
  SkeletonListRow,
} from "../../components";
import { fontWeight, spacing, useTheme } from "../../theme";
import { unblockWithUndo } from "./block-actions";
import { fetchBlockedPlayers, type BlockedPlayer } from "./moderation-api";
import { ModerationSnackbar } from "./ModerationSnackbar";

/** Rows of placeholder while the list loads. */
const SKELETON_ROWS = 3;

/**
 * Blocked members (ブロックした会員): the members the player has blocked, each
 * with an Unblock button. Reached from My Page; the route draws it inside
 * `Screen`, and the screen's title is set where the route is registered.
 * The snackbar is the last child of this view, which fills the screen.
 *
 * Unblocking runs at once, with no question asked, as Undo can take it
 * back: the row goes, and "Unblocked <name>." comes up with Undo, which
 * blocks again and reloads the list. A failed unblock puts the row back and
 * says why. A member whose account is gone or whose profile is now private
 * still has a row ("Member no longer available"), so the block can be
 * removed.
 */
export function BlockedPlayersScreen() {
  const { t } = useTranslation();
  const [players, setPlayers] = useState<BlockedPlayer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    const result = await fetchBlockedPlayers();
    if (!isCurrent()) return;
    if ("error" in result) {
      setFailed(true);
    } else {
      setFailed(false);
      setPlayers(result);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load(() => active);
      return () => {
        active = false;
      };
    }, [load]),
  );

  const nameOf = (player: BlockedPlayer) =>
    player.displayName ??
    player.username ??
    t("moderation.blockedPlayers.unavailable");

  const unblock = (player: BlockedPlayer) => {
    // The row goes at once; a failed call puts it back in its place.
    setPlayers((list) => withoutPlayer(list, player.userId));
    void unblockWithUndo(
      { userId: player.userId, name: nameOf(player) },
      {
        onUnblocked: () => {},
        // The Undo's block landed: the list is read again, so the row comes
        // back in the server's order.
        onBlocked: () => void load(),
      },
    ).then((landed) => {
      if (!landed) setPlayers((list) => withPlayer(list, player));
    });
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <ListSection>
          {failed && players === null ? (
            <ListRow title={t("moderation.blockedPlayers.loadFailed")} />
          ) : players === null ? (
            Array.from({ length: SKELETON_ROWS }, (_, i) => (
              <SkeletonListRow key={i} index={i} />
            ))
          ) : players.length === 0 ? (
            <ListRow title={t("moderation.blockedPlayers.empty")} />
          ) : (
            players.map((player) => (
              <BlockedPlayerRow
                key={player.userId}
                name={nameOf(player)}
                onUnblock={() => unblock(player)}
              />
            ))
          )}
        </ListSection>
      </ScrollView>
      <ModerationSnackbar />
    </View>
  );
}

function withoutPlayer(
  list: BlockedPlayer[] | null,
  userId: string,
): BlockedPlayer[] | null {
  return list?.filter((p) => p.userId !== userId) ?? null;
}

/**
 * The list with `player` back in it, newest block first as the server
 * orders it (ISO 8601 times sort as strings). Not the list from before the
 * unblock: another row may have gone since.
 */
function withPlayer(
  list: BlockedPlayer[] | null,
  player: BlockedPlayer,
): BlockedPlayer[] | null {
  if (!list || list.some((p) => p.userId === player.userId)) return list;
  return [...list, player].sort((a, b) =>
    b.blockedAt.localeCompare(a.blockedAt),
  );
}

/**
 * A blocked member's row: the name and an Unblock button. Not a `ListRow`
 * with the button as its `trailing`: a row is one accessibility element, so
 * a screen reader could not reach a button inside it. Padded and sized as a
 * `ListRow` so it sits in a `ListSection` the same way.
 */
function BlockedPlayerRow({
  name,
  onUnblock,
}: {
  name: string;
  onUnblock: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.name, { color: colors.foreground }]}>{name}</Text>
      <Button
        title={t("moderation.blockedPlayers.unblock")}
        onPress={onUnblock}
        variant="outline"
        size="sm"
        accessibilityLabel={`${t("moderation.blockedPlayers.unblock")}, ${name}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  // ListRow's own sizes, so the row lines up with the rest of the panel.
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 52,
  },
  name: {
    flex: 1,
    fontSize: 15,
    fontWeight: fontWeight.medium,
  },
});
