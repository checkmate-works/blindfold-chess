import type { ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";

import { ListIcon } from "../../../components/List";
import { TAB_ICONS } from "../../../navigation/tab-icons";
import { PracticeCardVisual } from "../../practice-list/PracticeCardVisual";
import {
  borderRadius,
  controlSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import type { ScriptChoice } from "../data/script";
import { ChoiceBoard } from "./ChoiceBoard";

/** The gap between cards, side by side or stacked. */
const GAP = spacing.sm;
/** A card's padding inside its 1px frame. */
const CARD_PADDING = 12;
/**
 * The largest a starting-position card's board gets. Two boards share the
 * chat's width; on a tablet they would otherwise grow past what a choice
 * needs.
 */
const MAX_CHOICE_BOARD = 150;
/** The widest a practice card's picture gets beside its text. */
const MAX_PRACTICE_VISUAL = 176;
/**
 * From this system text scale on, cards stack their parts (and the two
 * boards stack) instead of setting them side by side: the label and the
 * description would otherwise be squeezed into a column a word or two wide.
 */
const STACK_FONT_SCALE = 1.35;
/**
 * How far a card's badge rises above the card's top edge, and so the room
 * left above a group of cards that has one: about half the badge's height
 * at the default text size, which puts the pill across the card's frame.
 */
const BADGE_RISE = 10;

type ChoiceCardsProps = {
  choices: readonly ScriptChoice[];
  /** The chat's inner width, which the cards and their pictures fill. */
  width: number;
  onSelect: (choice: ScriptChoice) => void;
};

/**
 * One question's answers, drawn as cards in the chat right under the
 * mentor's question.
 *
 * Every answer sits in the chat rather than in a bar at the foot of the
 * screen: the starting positions and practices are chosen from their
 * pictures, and those belong in the conversation, and answering in the chat
 * for some questions and in a bar for others would leave the player
 * looking for where to answer. The bottom bar is kept for the final start
 * button alone. Once a card is tapped the cards go away and the player's
 * bubble keeps its name and a small picture; the cards not chosen are not
 * kept, since they would lengthen the scroll and stay on screen as cards
 * that can no longer be pressed.
 *
 * How each answer is drawn follows its `visual`:
 * - `tab` — a row: the tab's icon, then the label.
 * - `board` — two cards side by side, a board above the label and
 *   description; stacked when the text is enlarged.
 * - `practice` — a row: the module's practice-tab picture, then the label
 *   and description.
 * - `quiet` — a line of primary text with a chevron under the cards.
 *
 * A badge ("Recommended") is a pill laid across the card's top edge, out
 * of the card's flow. Set above the label inside the card, it pushed that
 * one card's label and description a line below its neighbour's, so two
 * cards of the same height read as misaligned; holding the same room open
 * in the other card would have left a hole between its board and its label.
 *
 * Each card is one button, read as its label, badge and description; the
 * pictures in it are hidden from screen readers.
 */
export function ChoiceCards({ choices, width, onSelect }: ChoiceCardsProps) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= STACK_FONT_SCALE;
  const cards = choices.filter((c) => !c.quiet);
  const quiet = choices.filter((c) => c.quiet);
  const boards =
    cards.length > 0 && cards.every((c) => c.visual?.kind === "board");

  // Two cards per row; each board is its card less the padding and both
  // frames (the card's and the board's own).
  const boardCardWidth = stacked ? width : (width - GAP) / 2;
  const boardSide = Math.max(
    0,
    Math.min(
      MAX_CHOICE_BOARD,
      Math.floor((width - GAP) / 2 - 2 * CARD_PADDING - 4),
    ),
  );
  const practiceVisualWidth = Math.min(
    MAX_PRACTICE_VISUAL,
    Math.floor((width - 2 * CARD_PADDING - 2) / 2),
  );

  const hasBadge = cards.some((c) => c.badgeKey);

  return (
    <View style={styles.container}>
      <View
        style={[
          boards ? styles.boardGrid : styles.list,
          hasBadge && styles.badgeRoom,
        ]}
      >
        {cards.map((choice) => (
          <ChoiceCard
            key={choice.id}
            choice={choice}
            onPress={() => onSelect(choice)}
            stacked={stacked}
            boardCardWidth={boardCardWidth}
            boardSide={boardSide}
            practiceVisualWidth={practiceVisualWidth}
          />
        ))}
      </View>
      {quiet.map((choice) => (
        <QuietChoice
          key={choice.id}
          choice={choice}
          onPress={() => onSelect(choice)}
        />
      ))}
    </View>
  );
}

function ChoiceCard({
  choice,
  onPress,
  stacked,
  boardCardWidth,
  boardSide,
  practiceVisualWidth,
}: {
  choice: ScriptChoice;
  onPress: () => void;
  stacked: boolean;
  boardCardWidth: number;
  boardSide: number;
  practiceVisualWidth: number;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const label = t(choice.labelKey);
  const description = choice.descriptionKey
    ? t(choice.descriptionKey)
    : undefined;
  const badge = choice.badgeKey ? t(choice.badgeKey) : undefined;
  const visual = choice.visual;

  const text: ReactNode = (
    <View style={styles.text}>
      <Text style={[styles.label, { color: colors.foreground }]}>{label}</Text>
      {description && (
        <Text style={[styles.description, { color: colors.mutedForeground }]}>
          {description}
        </Text>
      )}
    </View>
  );

  let body: ReactNode;
  let layout: StyleProp<ViewStyle>;
  switch (visual?.kind) {
    case "tab":
      layout = styles.row;
      body = (
        <>
          <ListIcon>
            {/* The tab bar's own pictures (`TAB_ICONS`), so the first
                question reads as a map of the app: the SF Symbol on iOS,
                the Material Community icon everywhere else. */}
            <SymbolView
              name={{ ios: TAB_ICONS[visual.tab].sf.default }}
              size={20}
              tintColor={colors.foreground}
              fallback={
                <MaterialCommunityIcons
                  accessible={false}
                  importantForAccessibility="no"
                  name={TAB_ICONS[visual.tab].material}
                  size={20}
                  color={colors.foreground}
                />
              }
            />
          </ListIcon>
          {text}
        </>
      );
      break;
    case "board":
      layout = [styles.column, { width: boardCardWidth }];
      body = (
        <>
          <View style={styles.boardSlot}>
            <ChoiceBoard fen={visual.fen} size={boardSide} />
          </View>
          {text}
        </>
      );
      break;
    case "practice":
      layout = stacked ? styles.column : styles.row;
      body = (
        <>
          <PracticeCardVisual
            slug={visual.slug}
            style={stacked ? undefined : { width: practiceVisualWidth }}
          />
          {text}
        </>
      );
      break;
    case undefined:
      layout = styles.row;
      body = text;
      break;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, badge, description]
        .filter(Boolean)
        .join(", ")}
      testID={`onboarding-choice-${choice.id}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        layout,
        {
          backgroundColor: pressed ? colors.muted : colors.card,
          borderColor: colors.panelBorder,
        },
      ]}
    >
      {body}
      {badge && (
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[styles.badge, { backgroundColor: colors.primary }]}
        >
          <Text
            style={[styles.badgeLabel, { color: colors.primaryForeground }]}
          >
            {badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function QuietChoice({
  choice,
  onPress,
}: {
  choice: ScriptChoice;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const label = t(choice.labelKey);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`onboarding-choice-${choice.id}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.quiet,
        { backgroundColor: pressed ? colors.muted : "transparent" },
      ]}
    >
      <Text style={[styles.quietLabel, { color: colors.primary }]}>
        {label}
      </Text>
      <Ionicons
        accessible={false}
        importantForAccessibility="no"
        name="chevron-forward"
        size={16}
        color={colors.primary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: GAP,
    marginTop: spacing.xs,
  },
  list: { gap: GAP },
  boardGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: CARD_PADDING,
    gap: CARD_PADDING,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  column: {
    flexDirection: "column",
  },
  boardSlot: { alignItems: "center" },
  // Grows into the row beside a picture; basis stays auto so that, in a
  // column inside the chat's ScrollView, it is not collapsed to zero.
  text: {
    flexGrow: 1,
    flexShrink: 1,
    gap: spacing.xs,
  },
  badgeRoom: { paddingTop: BADGE_RISE },
  badge: {
    position: "absolute",
    top: -BADGE_RISE,
    left: CARD_PADDING,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.bold,
  },
  label: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: fontWeight.semibold,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
  },
  quiet: {
    minHeight: controlSize.sm.minHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
    alignSelf: "flex-start",
  },
  quietLabel: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: fontWeight.semibold,
  },
});
