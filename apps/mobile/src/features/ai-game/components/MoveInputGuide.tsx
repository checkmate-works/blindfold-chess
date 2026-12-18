import { Keyboard, Mic } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "../../../components/BottomSheet";
import {
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";

export type GuidePage = "keys" | "voice" | "practice";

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
  const link = (page: GuidePage, label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        page === "practice" ? t("voiceInput.practice") : label
      }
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

const examples = [
  ["e4", "pawn"],
  ["Nf3", "knight"],
  ["Bxc4", "capture"],
  ["O-O / O-O-O", "castle"],
  ["e8=Q", "promotion"],
  ["Nbd2", "origin"],
] as const;

export function KeyboardHelpSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("moveInputDock.keyHelp")}
    >
      <View style={{ gap: spacing.md }}>
        <Text style={{ color: colors.foreground, fontSize: fontSize.md }}>
          {t("moveInputDock.notation.intro")}
        </Text>
        {examples.map(([move, key]) => (
          <View key={key} style={styles.row}>
            <Text
              style={[
                styles.column,
                { color: colors.mutedForeground, fontSize: fontSize.md },
              ]}
            >
              {t(`moveInputDock.notation.${key}`)}
            </Text>
            <Text
              style={{
                fontFamily: monoFont,
                fontSize: fontSize.md,
                color: colors.foreground,
              }}
            >
              {move}
            </Text>
          </View>
        ))}
      </View>
    </BottomSheet>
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
