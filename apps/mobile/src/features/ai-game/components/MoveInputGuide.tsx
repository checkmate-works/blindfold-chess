import { Keyboard, Mic } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";

/** What a link of the guide opens: the keyboard help or the voice help. */
export type GuidePage = "keys" | "voice";

/**
 * The closed move-input dock's guide (入力方法の案内): one row per way of
 * entering a move, each a short line and a single link to its help,
 * "How to type a move ›" and "How to say a move ›".
 *
 * @description
 * Each row has one way in, to its help, and the practice is reached from
 * there: every page of each help has a button that opens the practice on
 * that page's move. With the explanation and the practice behind separate
 * links, a player who went to the practice skipped how to write a move,
 * and one who read the help did not learn there was a practice. One way
 * in costs a single tap more to reach the practice. Cutting only the
 * voice row to one link was not taken: the two rows would differ in shape.
 *
 * The keyboard row and the voice row have the same shape, so the room the
 * closed dock leaves is shared out evenly between the two ways of entering
 * a move. Whether the voice practice may open (not while the game speaks
 * or waits for the other side's move) is the voice help's to decide, on
 * its practice buttons.
 *
 * The keyboard help is reached only from here, with the dock closed: the
 * open keypad panel has no "?" of its own.
 */
export function MoveInputGuide({
  hasVoice,
  open,
}: {
  hasVoice: boolean;
  open: (page: GuidePage) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const link = (page: GuidePage, label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`dock-guide-${page}`}
      onPress={() => open(page)}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.55 : 1 }]}
    >
      <Text
        style={{
          fontSize: fontSize.sm,
          fontWeight: fontWeight.semibold,
          color: colors.primary,
        }}
      >
        {label} ›
      </Text>
    </Pressable>
  );
  return (
    <ScrollView contentContainerStyle={styles.guide}>
      <View style={styles.row}>
        <Keyboard size={20} color={colors.mutedForeground} />
        <View style={styles.column}>
          <Text style={[styles.heading, { color: colors.foreground }]}>
            {t("moveInputDock.keys")}
          </Text>
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            {t("moveInputDock.keyHint")}
          </Text>
          {link("keys", t("moveInputDock.keyHelp"))}
        </View>
      </View>
      {hasVoice && (
        <View style={styles.row}>
          <Mic size={20} color={colors.mutedForeground} />
          <View style={styles.column}>
            <Text style={[styles.heading, { color: colors.foreground }]}>
              {t("moveInputDock.voice")}
            </Text>
            <Text style={[styles.hint, { color: colors.mutedForeground }]}>
              {t("voiceHelp.exampleLabel", {
                phrase: t("voiceHelp.examples.piece"),
                move: "Nf3",
              })}
            </Text>
            {link("voice", t("voiceHelp.open"))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  guide: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  row: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  column: { flex: 1, gap: spacing.xs },
  heading: { fontWeight: fontWeight.semibold, fontSize: fontSize.md },
  hint: { fontSize: fontSize.sm },
  link: {
    alignSelf: "flex-start",
    minHeight: touchTarget.minSize,
    justifyContent: "center",
  },
});
