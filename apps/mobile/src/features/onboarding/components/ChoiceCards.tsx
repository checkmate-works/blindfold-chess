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
import { useTranslation } from "react-i18next";

import { ListIcon } from "../../../components/List";
import { PracticeCardVisual } from "../../practice-list/PracticeCardVisual";
import {
  borderRadius,
  controlSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import type { ChoiceVisual, ScriptChoice } from "../data/script";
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
 * The tabs' own icons, so the first question reads as a map of the app.
 * The tab bar (`app/(tabs)/_layout.tsx`) is drawn by the OS through
 * `NativeTabs`, so its icons cannot be reused as components; these are the
 * Material Community Icons it hands Android. iOS draws SF Symbols there,
 * which need `expo-symbols` and a native build to draw in a screen. Keep
 * them in step with the layout when a tab's icon changes.
 */
const TAB_ICONS = {
  play: "chess-knight",
  practice: "dumbbell",
  learn: "book-open-variant",
} as const satisfies Record<
  Extract<ChoiceVisual, { kind: "tab" }>["tab"],
  keyof typeof MaterialCommunityIcons.glyphMap
>;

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
 * - `board` — two cards side by side, a board above the label, description
 *   and badge; stacked when the text is enlarged.
 * - `practice` — a row: the module's practice-tab picture, then the label
 *   and description.
 * - `quiet` — a line of primary text with a chevron under the cards.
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

  return (
    <View style={styles.container}>
      <View style={boards ? styles.boardGrid : styles.list}>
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
      {badge && (
        <View style={[styles.badge, { backgroundColor: colors.primary }]}>
          <Text
            style={[styles.badgeLabel, { color: colors.primaryForeground }]}
          >
            {badge}
          </Text>
        </View>
      )}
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
            <MaterialCommunityIcons
              accessible={false}
              importantForAccessibility="no"
              name={TAB_ICONS[visual.tab]}
              size={20}
              color={colors.foreground}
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
  badge: {
    alignSelf: "flex-start",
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
