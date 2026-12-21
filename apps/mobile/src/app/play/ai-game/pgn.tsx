import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomBar, Button, ListSection, Screen } from "../../../components";
import { PgnField } from "../../../features/recall/components/PgnField";
import {
  checkPgnStart,
  PGN_CHECK_DELAY_MS,
  pgnDiagnosisMessage,
  pgnSetupParams,
  type PgnStartCheck,
  pgnSummaryMessage,
} from "../../../features/ai-game/lib/pgn-start";
import { useKeyboardCover } from "../../../hooks/useKeyboardCover";
import { fontSize, spacing, useTheme } from "../../../theme";

/** A verdict and the text it was reached on. */
type Checked = { readonly text: string; readonly check: PgnStartCheck };

const NOTHING_CHECKED: Checked = { text: "", check: { status: "empty" } };

/**
 * Game from a PGN (PGN から対局): a pasted game, read with the shared
 * `resolvePgnStart` the web's PGN form uses, then Next to the setup screen
 * (`/play/ai-game`) with the game's start: its `[FEN]` position, if it
 * names one, and its mainline as the moves already played. The player's
 * colour is preset to `deriveSideFromPgn`, the side to move after the last
 * move, as on the web, and can be changed on the setup screen.
 *
 * @description
 * The game goes on from the end of the mainline. There is no choosing a
 * move part-way through, on the web either: a player who wants an earlier
 * position deletes the moves after it, which the line under the box says.
 *
 * The text is read a second after the last change (`PGN_CHECK_DELAY_MS`),
 * the web's delay, not on every keystroke. Under the box it then says how
 * many half-moves were read and whose move it is, or, for text that does
 * not read, the shared `diagnosePgn`'s sentence (which move cannot be
 * played, at which move number). Next reads the
 * current text at once rather than wait for the delay, and stays off only
 * while the box is empty or the text as it stands has been found unreadable.
 *
 * The box is recall's `PgnField`; its strings are under `recall.pgnInput.*`
 * but say nothing particular to recall, so they are used as they are.
 *
 * Next stays above the keyboard. The box takes several lines, so Return
 * adds a line and nothing on the keyboard closes it; with Next under the
 * keyboard a player who had just pasted a game saw no way on. The screen
 * is padded by what the keyboard covers, less the home indicator's inset,
 * which the bar pads for itself and the keyboard already covers, plus a
 * small gap so the button does not touch the keys.
 *
 * Everything is worked out on the device, so a signed-out player uses the
 * screen as is.
 */
export default function PgnStartScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardCover = useKeyboardCover();
  const [pgn, setPgn] = useState("");
  const [checked, setChecked] = useState<Checked>(NOTHING_CHECKED);

  useEffect(() => {
    const timer = setTimeout(
      () => setChecked({ text: pgn, check: checkPgnStart(pgn) }),
      PGN_CHECK_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [pgn]);

  // A cleared box says nothing at once; otherwise the last verdict stands
  // until the next one, as on the web.
  const shown = pgn.trim() === "" ? NOTHING_CHECKED.check : checked.check;
  const message =
    shown.status === "readable"
      ? pgnSummaryMessage(shown)
      : shown.status === "unreadable"
        ? pgnDiagnosisMessage(shown.diagnosis)
        : null;
  const nextDisabled =
    pgn.trim() === "" ||
    (checked.text === pgn && checked.check.status !== "readable");

  const handleNext = () => {
    const check = checked.text === pgn ? checked.check : checkPgnStart(pgn);
    setChecked({ text: pgn, check });
    if (check.status !== "readable") return;
    router.push({
      pathname: "/play/ai-game",
      params: pgnSetupParams(pgn, check),
    });
  };

  return (
    <Screen
      edges={[]}
      style={{
        paddingBottom:
          keyboardCover > 0
            ? Math.max(0, keyboardCover - insets.bottom) + spacing.sm
            : 0,
      }}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <ListSection footer={t("aiGame.starts.pgn.footer")}>
          <View style={styles.panelBody}>
            <PgnField
              value={pgn}
              onChange={setPgn}
              valid={shown.status === "readable"}
              invalid={shown.status === "unreadable"}
            />
            {message && (
              <Text
                style={[
                  styles.status,
                  {
                    color:
                      shown.status === "unreadable"
                        ? colors.destructive
                        : colors.mutedForeground,
                  },
                ]}
                testID="pgn-start-status"
              >
                {t(message.key, message.values)}
              </Text>
            )}
          </View>
        </ListSection>
      </ScrollView>
      <BottomBar>
        <Button
          title={t("common.next")}
          icon="arrow-forward"
          onPress={handleNext}
          disabled={nextDisabled}
          size="lg"
          fullWidth
          testID="pgn-start-next"
        />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  panelBody: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  status: {
    fontSize: fontSize.sm,
  },
});
