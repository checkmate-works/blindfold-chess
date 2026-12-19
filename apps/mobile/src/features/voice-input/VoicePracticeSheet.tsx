import { useState } from "react";
import * as Linking from "expo-linking";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { fontSize, fontWeight, monoFont, spacing, useTheme } from "../../theme";
import {
  MovePracticePager,
  type MovePracticeCard,
} from "../help/MovePracticePager";
import { VOICE_HELP_PAGES, VOICE_PRACTICE_TARGETS } from "./help-examples";
import { useVoiceMoveInput, type VoiceNotice } from "./useVoiceMoveInput";
import { voiceNoticeMessage } from "./voice-notice-message";
import { VoiceStatusRow } from "./VoiceStatusRow";

const examples = VOICE_HELP_PAGES.flatMap((page) => page.examples);

/**
 * Voice practice sheet (音声入力の練習のシート): the voice practice alone in
 * a sheet, opened from the settings screen. In a game the practice opens
 * inside the voice help instead (`VoiceHelpSheet`).
 *
 * @description
 * The sheet is edge to edge because the practice's row of cards spans the
 * whole sheet; the practice draws its own side margins. The practice is
 * mounted only while the sheet is shown, so closing the sheet stops a
 * microphone still listening.
 */
export function VoicePracticeSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("voiceInput.practice")}
      edgeToEdge
    >
      {visible && <VoicePractice />}
    </BottomSheet>
  );
}

/**
 * Voice practice (音声入力の練習): the moves the voice help teaches, one at
 * a time, each a card with the move and the ways to say it, and below the
 * cards the game's own voice status row (`VoiceStatusRow`), whose round
 * mark starts and stops the microphone and whose texts tell whether what
 * was said is read as that move.
 *
 * @description
 * The row is the one the AI game's voice panel draws, not a look-alike with
 * text buttons ("Start listening", "Try again"), so the mark pressed here
 * is the mark pressed in a game, as the keyboard practice uses the game's
 * own keypad. A stopped microphone reads as the game's paused state (a
 * crossed-out microphone, "paused" and how to start again), and the same
 * states use the game's words; only the hint while listening is the
 * practice's own, since the game's points at a "?" the practice does not
 * have. The row always shows one title and one body, and the mark sets its
 * height, so starting, the words heard and the verdict replace one another
 * without the content-sized sheet growing and the cards moving up; only
 * "Open Settings" after a refused microphone adds a line.
 *
 * Only the cards turn sideways (`MovePracticePager`); the status row and
 * the way to the system settings stay fixed below them, so a tap on the
 * microphone never lands on a card being swiped. They are built afresh for
 * each card (`key={current}`, needed because two cards can share a
 * position), so a microphone still listening stops as the card
 * turns (`useVoiceMoveInput` stops when it unmounts) and a late result is
 * not taken for the new card's move; what was heard and the verdict go
 * with it. A card whose move was recognised stays marked until the
 * practice closes, since the cards can be visited in any order.
 *
 * Nothing said here reaches the game: no callback here has access to the
 * game's input field or its submit handler.
 */
export function VoicePractice({
  initialIndex = 0,
}: {
  /** The card shown first; the help opens the practice on its page's move. */
  initialIndex?: number;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [current, setCurrent] = useState(initialIndex);
  const [solved, setSolved] = useState<ReadonlySet<number>>(() => new Set());

  const renderCard = (index: number, { titleRef }: MovePracticeCard) => {
    const { fen, san } = VOICE_PRACTICE_TARGETS[index];
    return (
      <>
        <Text ref={titleRef} style={[styles.san, { color: colors.foreground }]}>
          {san}
        </Text>
        {examples
          .filter((e) => e.san === san && e.fen === fen)
          .map((e) => {
            // voiceHelp.examples.piece, voiceHelp.examples.other,
            // voiceHelp.examples.pawn, voiceHelp.examples.pieceTo,
            // voiceHelp.examples.pieceTakes, voiceHelp.examples.pawnTakes,
            // voiceHelp.examples.castleShort, voiceHelp.examples.castleLong,
            // voiceHelp.examples.promotion, voiceHelp.examples.byFile,
            // voiceHelp.examples.byRank, voiceHelp.examples.bySquare,
            // voiceHelp.examples.alphabet
            const phrase = t(`voiceHelp.examples.${e.key}`);
            return (
              <Text
                key={e.key}
                style={[styles.phrase, { color: colors.foreground }]}
              >
                {phrase}
              </Text>
            );
          })}
      </>
    );
  };

  return (
    <View style={styles.root}>
      <Text style={[styles.inset, { color: colors.mutedForeground }]}>
        {t("voiceInput.practiceHint")}
      </Text>
      <MovePracticePager
        count={VOICE_PRACTICE_TARGETS.length}
        current={current}
        onChange={setCurrent}
        renderCard={renderCard}
        solved={solved}
      />
      <Attempt
        key={current}
        index={current}
        onSolved={() => setSolved((done) => new Set(done).add(current))}
      />
    </View>
  );
}

// Remounted per card (`key`), even for consecutive moves in the same
// position, so the microphone stops and what was heard is dropped.
function Attempt({ index, onSolved }: { index: number; onSolved: () => void }) {
  const { t } = useTranslation();
  const { fen, san } = VOICE_PRACTICE_TARGETS[index];
  const [heard, setHeard] = useState("");
  const [feedback, setFeedback] = useState("");
  const [notice, setNotice] = useState<VoiceNotice | null>(null);
  const voice = useVoiceMoveInput({
    fen,
    enabled: true,
    stopOnNotice: true,
    onTranscript: setHeard,
    onMove: (move) => {
      if (move === san) onSolved();
      setFeedback(
        move === san
          ? t("voiceInput.matched")
          : t("voiceInput.mismatch", { move }),
      );
    },
    onUnsureMove: (move) => setFeedback(t("voiceInput.unsureResult", { move })),
    onNotice: setNotice,
  });
  const toggle = () => {
    if (!voice.active) {
      setHeard("");
      setFeedback("");
      setNotice(null);
    }
    voice.toggle();
  };
  const text = notice ? voiceNoticeMessage(t, notice) : feedback;

  let mark: "recording" | "idle" | "off";
  let title: string;
  let body: string;
  if (voice.active && !voice.listening) {
    mark = "idle";
    title = t("moveInputDock.status.starting");
    body = t("moveInputDock.status.startingHint");
  } else if (voice.active) {
    mark = "recording";
    title = t("moveInputDock.status.listening");
    body = heard
      ? t("moveInputDock.status.hearing", { heard })
      : t("voiceInput.practiceListeningHint");
  } else if (!text) {
    mark = "off";
    title = t("moveInputDock.status.paused");
    body = t("moveInputDock.status.pausedHint");
  } else {
    // The verdict (or why nothing was read) is the title; what was heard
    // stays under it, except where the words were not read as a move.
    mark = "off";
    title = text;
    body =
      heard && notice?.kind !== "not-recognized"
        ? t("moveInputDock.status.hearing", { heard })
        : t("moveInputDock.status.pausedHint");
  }

  return (
    <View style={styles.inset}>
      <VoiceStatusRow
        mark={mark}
        title={title}
        body={body}
        onPressMark={voice.available ? toggle : undefined}
        markLabel={
          voice.active
            ? t("moveInputDock.stopListening")
            : t("moveInputDock.startListening")
        }
        subscribeVolume={voice.subscribeVolume}
        markTestID="practice-status-mark"
        action={
          notice?.kind === "permission-denied" ? (
            <Button
              title={t("voiceInput.openSettings")}
              variant="outline"
              onPress={() => void Linking.openSettings()}
            />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  inset: { paddingHorizontal: spacing.lg },
  san: { fontFamily: monoFont, fontSize: fontSize.xl },
  phrase: { fontSize: fontSize.md, fontWeight: fontWeight.semibold },
});
