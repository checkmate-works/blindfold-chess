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

/**
 * What a link of the guide opens: the keyboard help (`keys`) or its
 * practice (`keysPractice`), the voice help (`voice`) or its practice
 * (`practice`).
 */
export type GuidePage = "keys" | "keysPractice" | "voice" | "practice";

/**
 * The closed move-input dock's guide (入力方法の案内): one row per way of
 * entering a move, each with its two links, its help and its practice.
 *
 * @description
 * The keyboard row and the voice row have the same shape, a short line and
 * then "How to …" and "Practice", so the room the closed dock leaves is
 * shared out evenly between the two ways of entering a move, and a player
 * who found one practice finds the other in the same place. The helps
 * offer their practice again on every page.
 *
 * The keyboard practice can always be opened: it uses no microphone. The
 * voice practice only while the game is neither speaking nor waiting for
 * the other side's move (`canPractice`).
 *
 * The keyboard help is reached only from here, with the dock closed: the
 * open keypad panel has no "?" of its own.
 */
export function MoveInputGuide({
  hasVoice,
  canPractice,
  open,
}: {
  hasVoice: boolean;
  canPractice: boolean;
  open: (page: GuidePage) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  // The two "Practice" links name what they practise for a screen reader,
  // which reads a link apart from the row that says which input it is in.
  const accessibilityLabels: Partial<Record<GuidePage, string>> = {
    practice: t("voiceInput.practice"),
    keysPractice: t("keyboardHelp.practice.title"),
  };
  const link = (page: GuidePage, label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabels[page] ?? label}
      testID={`dock-guide-${page}`}
      onPress={() => open(page)}
      disabled={page === "practice" && !canPractice}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.55 : 1 }]}
    >
      <Text
        style={{
          fontSize: fontSize.sm,
          fontWeight: fontWeight.semibold,
          color:
            page === "practice" && !canPractice
              ? colors.mutedForeground
              : colors.primary,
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
          <View style={styles.links}>
            {link("keys", t("moveInputDock.keyHelp"))}
            {link("keysPractice", t("moveInputDock.practiceLink"))}
          </View>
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
            <View style={styles.links}>
              {link("voice", t("voiceHelp.open"))}
              {link("practice", t("moveInputDock.practiceLink"))}
            </View>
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
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.lg },
  link: { minHeight: touchTarget.minSize, justifyContent: "center" },
});
