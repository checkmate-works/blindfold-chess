import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../components/Button";
import { VoicePractice } from "./VoicePracticeSheet";
import { PagedSheet, type SheetPage } from "../help/PagedSheet";
import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  useTheme,
} from "../../theme";
import {
  VOICE_HELP_PAGES,
  VOICE_PRACTICE_START,
  type VoiceHelpExample,
} from "./help-examples";

type Props = {
  visible: boolean;
  /**
   * Whether the practice may open now: not while the game speaks or waits
   * for the other side's move, when the microphone would compete with it.
   */
  canPractice: boolean;
  onClose: () => void;
};

/**
 * How to say a move (指し手の言い方): the help opened from the "?" of the
 * voice panel and from the closed dock's guide, one kind of move per page
 * with the phrases that play it, every page with a way into the practice.
 *
 * @description
 * The panel's own line has room for one example, and one example reads as
 * the only way: "caballo f3" tells a Spanish player nothing about
 * captures or castling, and hides that the English names work too. The
 * pages give each kind of move its examples, the ways a move may be
 * shortened, and what to do when the recognizer keeps getting a move
 * wrong.
 *
 * Each example is the phrase and the move it plays, so the player sees
 * what the phrase is taken for. The phrases are checked against the
 * matcher in every language (`help-examples.ts`).
 *
 * The pages' practice buttons are the only way into the practice from a
 * game: the dock's guide links only to this help, so a player who comes
 * to practise passes the explanation, and one who reads it finds the
 * practice under every page. The button is an outline one, not a grey
 * ghost, since being the only way in it must not be overlooked. It opens
 * the practice on the page's own move (`VOICE_PRACTICE_START`), so the
 * move just read is practised without swiping through the ten cards from
 * the first. It is disabled while `canPractice` is false.
 *
 * The practice opens in the same native sheet (`detail`), and "Back to
 * the help" returns to the page left. Whether the practice is open is
 * kept here, not by the dock: nothing outside opens the practice
 * directly, and the sheet stays open through the practice, so the
 * caller's suspension of the game's microphone while this sheet is up
 * (a player reading an example aloud would otherwise play it) covers the
 * practice too. It is forgotten each time the sheet opens, so the help
 * always opens on its pages. The practice is mounted only while the sheet
 * is shown, so closing the sheet stops its microphone.
 */
export function VoiceHelpSheet({ visible, canPractice, onClose }: Props) {
  const { t } = useTranslation();
  // The card the practice opened on, or null while the pages are shown.
  const [practiceAt, setPracticeAt] = useState<number | null>(null);
  // Reset while rendering, not in an effect, so the sheet never shows one
  // frame of the practice left open the last time.
  const [shownBefore, setShownBefore] = useState(visible);
  if (visible !== shownBefore) {
    setShownBefore(visible);
    if (visible) setPracticeAt(null);
  }
  const pages: SheetPage[] = VOICE_HELP_PAGES.map(({ key, examples }) => ({
    key,
    // voiceHelp.pages.basics.title, voiceHelp.pages.captures.title,
    // voiceHelp.pages.special.title, voiceHelp.pages.twoPieces.title,
    // voiceHelp.pages.trouble.title
    title: t(`voiceHelp.pages.${key}.title`),
    // voiceHelp.pages.basics.body, voiceHelp.pages.captures.body,
    // voiceHelp.pages.special.body, voiceHelp.pages.twoPieces.body,
    // voiceHelp.pages.trouble.body
    body: t(`voiceHelp.pages.${key}.body`),
    visual: (
      <View style={{ gap: spacing.sm }}>
        <Examples examples={examples} />
        <Button
          title={t("voiceInput.practice")}
          variant="outline"
          size="sm"
          disabled={!canPractice}
          onPress={() => setPracticeAt(VOICE_PRACTICE_START[key])}
        />
      </View>
    ),
  }));
  return (
    <PagedSheet
      detail={
        visible && practiceAt !== null
          ? {
              title: t("voiceInput.practice"),
              content: <VoicePractice initialIndex={practiceAt} />,
              onBack: () => setPracticeAt(null),
            }
          : undefined
      }
      pages={pages}
      visible={visible}
      onClose={onClose}
    />
  );
}

/** The phrases of one page, each beside the move it plays. */
function Examples({ examples }: { examples: readonly VoiceHelpExample[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.examples,
        { backgroundColor: colors.background, borderColor: colors.panelBorder },
      ]}
    >
      {examples.map(({ key, san }) => {
        // voiceHelp.examples.piece, voiceHelp.examples.pawn,
        // voiceHelp.examples.other, voiceHelp.examples.pieceTo,
        // voiceHelp.examples.pieceTakes, voiceHelp.examples.pawnTakes,
        // voiceHelp.examples.castleShort, voiceHelp.examples.castleLong,
        // voiceHelp.examples.promotion, voiceHelp.examples.byFile,
        // voiceHelp.examples.byRank, voiceHelp.examples.bySquare, voiceHelp.examples.alphabet
        const phrase = t(`voiceHelp.examples.${key}`);
        return (
          <View
            key={key}
            style={styles.example}
            accessible
            accessibilityLabel={t("voiceHelp.exampleLabel", {
              phrase,
              move: san,
            })}
          >
            <Text style={[styles.phrase, { color: colors.foreground }]}>
              {phrase}
            </Text>
            <Text style={[styles.move, { color: colors.mutedForeground }]}>
              {san}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  examples: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  example: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  phrase: {
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  move: {
    fontSize: fontSize.md,
    fontFamily: monoFont,
  },
});
