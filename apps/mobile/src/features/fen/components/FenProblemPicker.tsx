import { View, Text, StyleSheet, TextInput } from "react-native";
import { useTranslation } from "react-i18next";
import {
  FEN_PROBLEMS,
  getPositionName,
  type FenSettings,
} from "@blindfold-chess/features/fen-practice";

import { ListRow, ListSection, SegmentedControl } from "../../../components";
import { useTheme, spacing, fontSize, monoFont } from "../../../theme";

type FenProblemPickerProps = {
  settings: FenSettings;
  onUpdate: (patch: Partial<FenSettings>) => void;
  /** The built-in problem the run will use, by `FEN_PROBLEMS` id. */
  presetId: string;
  onSelectPreset: (id: string) => void;
  /** The custom FEN is not a well-formed FEN (an empty one is not an error). */
  customFenInvalid: boolean;
};

/**
 * The one problem a FEN run plays: the source toggle, then either the
 * built-in problems as a single-choice list (the chosen one checked) or one
 * FEN of the player's own. A run is always one problem, as a position-memory
 * or puzzle run is, so the web's problem count and shuffle have nothing left
 * to set. The web's board preview of a built-in problem is left out too: it
 * shows the very position the drill asks the player to build from the FEN.
 */
export function FenProblemPicker({
  settings,
  onUpdate,
  presetId,
  onSelectPreset,
  customFenInvalid,
}: FenProblemPickerProps) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();

  return (
    <>
      <ListSection title={t("fen.setup.problemSource")}>
        <View style={styles.switchRow}>
          <SegmentedControl
            testIDPrefix="source-"
            options={[
              { value: "preset", label: t("fen.setup.presetProblems") },
              { value: "custom", label: t("fen.setup.enterFen") },
            ]}
            value={settings.useCustomFen ? "custom" : "preset"}
            onChange={(source) =>
              onUpdate({ useCustomFen: source === "custom" })
            }
          />
        </View>
      </ListSection>

      {settings.useCustomFen ? (
        <ListSection title={t("fen.setup.customFenDescription")}>
          <TextInput
            value={settings.customFenInput}
            onChangeText={(customFenInput) => onUpdate({ customFenInput })}
            placeholder={t("fen.setup.customFenPlaceholder")}
            placeholderTextColor={colors.mutedForeground}
            // Wraps the long FEN over lines, but Return closes the keyboard
            // rather than starting a second FEN.
            multiline
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            testID="custom-fen-input"
            style={[styles.input, { color: colors.foreground }]}
          />
          {customFenInvalid && (
            <Text style={[styles.error, { color: colors.destructive }]}>
              {t("fen.setup.invalidFen")}
            </Text>
          )}
        </ListSection>
      ) : (
        <ListSection title={t("fen.setup.presetDescription")}>
          {FEN_PROBLEMS.map((problem) => (
            <ListRow
              key={problem.id}
              title={getPositionName(problem, i18n.language)}
              accessory={problem.id === presetId ? "check" : "none"}
              onPress={() => onSelectPreset(problem.id)}
              testID={`preset-${problem.id}`}
            />
          ))}
        </ListSection>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  switchRow: {
    padding: spacing.sm + 4,
  },
  input: {
    minHeight: 96,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 4,
    paddingBottom: spacing.sm + 4,
    fontFamily: monoFont,
    fontSize: fontSize.sm,
    textAlignVertical: "top",
  },
  error: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.sm,
  },
});
