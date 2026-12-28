import { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import { deriveSideFromPgn } from "@blindfold-chess/features/ai-game";

import {
  ListIcon,
  ListRow,
  ListSection,
  PracticeSetupScreen,
  SwitchRow,
} from "../../../components";
import { ColorSelector } from "../../../features/recall/components/ColorSelector";
import { RECALL_HELP_VISUALS } from "../../../features/recall/components/HelpVisuals";
import { PgnField } from "../../../features/recall/components/PgnField";
import { readRecallPgn } from "../../../features/recall/lib/pgn";
import {
  RECALL_SAMPLE_PARAM,
  SAMPLE_PGN,
  useRecallSettings,
} from "../../../features/recall/settings";
import { useSettingParam } from "../../../lib/use-setting-param";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * Recall setup (the web's `/practice/recall`): the PGN to replay and the
 * side to recall, then Start. The web's sections — the PGN box under its
 * heading, the colour picker under "Select Your Color" — are grouped
 * panels here.
 *
 * As on the web, a newly pasted PGN picks the side to move after its last
 * move until the player picks a side themselves, and Start stays off while
 * the PGN does not read. The web's other PGN sources (a Lichess URL, the
 * site's saved games) are not offered; the sample game stands in for
 * trying it without a PGN at hand.
 *
 * "Auto-fill opponent's moves" is a switch under the colour, which it goes
 * with: the colour says which side is recalled, the switch whether the
 * other side's moves are entered too. The web has it only in the session;
 * the app's session has room for it only behind the header's gear, where
 * a player does not find it, so it is set here and the gear is for a
 * change of mind mid-run. Either writes `RecallSettings.autoOpponent`,
 * which every recall starts with, one opened from a game included.
 */
export default function RecallSetup() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { settings, isLoaded, updateSettings } = useRecallSettings();
  // The web re-derives the side only until it is picked by hand, for this
  // visit; a side kept from an earlier visit is not overridden on load.
  const sidePicked = useRef(false);

  useSettingParam(RECALL_SAMPLE_PARAM, ["1"], isLoaded, () => {
    sidePicked.current = true;
    updateSettings({ pgn: SAMPLE_PGN, playerColor: "white" });
  });

  const game = readRecallPgn(settings.pgn);
  const invalid = settings.pgn.trim() !== "" && game === null;

  const changePgn = (pgn: string) => {
    // Only a PGN with a move to recall sets the side.
    const side =
      readRecallPgn(pgn) !== null && !sidePicked.current
        ? deriveSideFromPgn(pgn)
        : null;
    updateSettings(side ? { pgn, playerColor: side } : { pgn });
  };

  const handleStart = () => {
    if (!game) return;
    router.push({
      pathname: "/practice/recall/session",
      params: { pgn: settings.pgn, color: settings.playerColor, from: "setup" },
    });
  };

  return (
    <PracticeSetupScreen
      isLoaded={isLoaded}
      onStart={handleStart}
      startDisabled={game === null}
      helpVisuals={RECALL_HELP_VISUALS}
    >
      <ListSection title={t("recall.setup.pgnLabel")}>
        <View style={styles.panelBody}>
          <PgnField
            value={settings.pgn}
            onChange={changePgn}
            valid={game !== null}
            invalid={invalid}
          />
          {invalid && (
            <Text style={[styles.error, { color: colors.destructive }]}>
              {t("recall.setup.invalidPgn")}
            </Text>
          )}
        </View>
        <ListRow
          title={t("recall.setup.useSample")}
          leading={<ListIcon ionicon="document-text-outline" />}
          onPress={() => changePgn(SAMPLE_PGN)}
          testID="recall-use-sample"
        />
      </ListSection>

      <ListSection title={t("recall.setup.color.title")}>
        <View style={styles.panelBody}>
          <ColorSelector
            value={settings.playerColor}
            onChange={(playerColor) => {
              sidePicked.current = true;
              updateSettings({ playerColor });
            }}
          />
        </View>
        <SwitchRow
          label={t("recall.autoOpponentMoves")}
          value={settings.autoOpponent}
          onChange={(autoOpponent) => updateSettings({ autoOpponent })}
          testID="recall-setup-auto-opponent"
        />
      </ListSection>
    </PracticeSetupScreen>
  );
}

const styles = StyleSheet.create({
  panelBody: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  error: {
    fontSize: fontSize.sm,
  },
});
