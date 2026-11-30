import React from "react";
import { StyleSheet, Text, View, Image } from "react-native";
import { MENTOR } from "../constants/mentor";
import type { ChoiceVisual } from "../data/script";
import { PracticeCardVisual } from "../../practice-list/PracticeCardVisual";
import { useTheme } from "../../../theme";
import { ChoiceBoard } from "./ChoiceBoard";

/** The side of the board on the player's bubble for a chosen position. */
const BUBBLE_BOARD_SIZE = 72;

interface ChatBubbleProps {
  text: string;
  isSystem: boolean;
  /**
   * The chosen card's picture, drawn above the player's words: the cards
   * are gone once answered, so the bubble keeps what was picked. A tab
   * choice has no picture here; its words are enough.
   */
  visual?: ChoiceVisual;
}

export const ChatBubble = ({ text, isSystem, visual }: ChatBubbleProps) => {
  const { colors } = useTheme();

  if (isSystem) {
    return (
      <View style={styles.systemRow}>
        <View style={styles.avatarContainer}>
          <Image
            source={MENTOR.avatar}
            style={[styles.avatar, { backgroundColor: colors.muted }]}
          />
        </View>
        <View style={styles.systemBubbleContainer}>
          <Text style={[styles.mentorName, { color: colors.mutedForeground }]}>
            {MENTOR.name}
          </Text>
          <View
            style={[styles.systemBubble, { backgroundColor: colors.secondary }]}
          >
            <Text style={[styles.systemText, { color: colors.foreground }]}>
              {text}
            </Text>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.userRow}>
      <View style={[styles.userBubble, { backgroundColor: colors.primary }]}>
        {visual?.kind === "board" && (
          // ChoiceBoard brings its own panelBorder frame, so the board's
          // edge does not sink into the bubble's blue.
          <ChoiceBoard fen={visual.fen} size={BUBBLE_BOARD_SIZE} />
        )}
        {visual?.kind === "practice" && (
          <PracticeCardVisual slug={visual.slug} />
        )}
        <Text style={[styles.userText, { color: colors.primaryForeground }]}>
          {text}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  systemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginVertical: 8,
  },
  avatarContainer: {
    marginRight: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  systemBubbleContainer: {
    flex: 1,
    maxWidth: "80%",
  },
  mentorName: {
    fontSize: 12,
    marginBottom: 4,
    marginLeft: 4,
  },
  systemBubble: {
    padding: 12,
    borderRadius: 16,
    borderTopLeftRadius: 4,
  },
  systemText: {
    fontSize: 16,
    lineHeight: 22,
  },
  userRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginVertical: 8,
  },
  userBubble: {
    maxWidth: "80%",
    alignItems: "flex-end",
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderBottomRightRadius: 4,
  },
  userText: {
    fontSize: 16,
    lineHeight: 22,
  },
});
