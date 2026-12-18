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
 * cards a microphone that tells whether what was said is read as that move.
 *
 * @description
 * Only the cards turn sideways (`MovePracticePager`); the status, the
 * microphone and the way to the system settings stay fixed below them, so
 * a tap on the microphone never lands on a card being swiped. They are
 * built afresh for each card (`key={current}`, needed because two cards
 * can share a position), so a microphone still listening stops as the card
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
  const { colors } = useTheme();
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
  return (
    <View style={[styles.inset, styles.attempt]}>
      <View accessibilityLiveRegion="polite" style={{ gap: spacing.xs }}>
        {voice.active && (
          <Text style={{ color: colors.primary }}>
            {voice.listening
              ? t("moveInputDock.status.listening")
              : t("moveInputDock.status.starting")}
          </Text>
        )}
        {!!heard && notice?.kind !== "not-recognized" && (
          <Text style={{ color: colors.mutedForeground }}>
            {t("moveInputDock.status.hearing", { heard })}
          </Text>
        )}
        {!!text && (
          <Text style={[styles.phrase, { color: colors.foreground }]}>
            {text}
          </Text>
        )}
      </View>
      {notice?.kind === "permission-denied" && (
        <Button
          title={t("voiceInput.openSettings")}
          variant="outline"
          onPress={() => void Linking.openSettings()}
        />
      )}
      <Button
        icon={voice.active ? "stop" : "mic"}
        title={
          voice.active
            ? t("moveInputDock.stopListening")
            : text
              ? t("voiceInput.again")
              : t("voiceInput.practiceStart")
        }
        onPress={toggle}
        disabled={!voice.available}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  inset: { paddingHorizontal: spacing.lg },
  attempt: { gap: spacing.md },
  san: { fontFamily: monoFont, fontSize: fontSize.xl },
  phrase: { fontSize: fontSize.md, fontWeight: fontWeight.semibold },
});
