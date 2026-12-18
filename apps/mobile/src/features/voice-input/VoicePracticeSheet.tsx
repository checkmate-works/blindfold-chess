import { useState } from "react";
import * as Linking from "expo-linking";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import {
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  useTheme,
  borderRadius,
} from "../../theme";
import { VOICE_HELP_PAGES } from "./help-examples";
import { useVoiceMoveInput, type VoiceNotice } from "./useVoiceMoveInput";
import { voiceNoticeMessage } from "./voice-notice-message";

const examples = VOICE_HELP_PAGES.flatMap((page) => page.examples);
const targets = examples.filter(
  (item, index) =>
    examples.findIndex((e) => e.fen === item.fen && e.san === item.san) ===
    index,
);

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
    >
      {visible && <VoicePractice />}
    </BottomSheet>
  );
}

export function VoicePractice() {
  const [index, setIndex] = useState(0);
  return (
    <Attempt
      key={index}
      index={index}
      next={() => setIndex((index + 1) % targets.length)}
    />
  );
}

// Remount even for consecutive moves in the same position. No callback
// here has access to the game's input field or its submit handler.
function Attempt({ index, next }: { index: number; next: () => void }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { fen, san } = targets[index];
  const [heard, setHeard] = useState("");
  const [feedback, setFeedback] = useState("");
  const [notice, setNotice] = useState<VoiceNotice | null>(null);
  const voice = useVoiceMoveInput({
    fen,
    enabled: true,
    stopOnNotice: true,
    onTranscript: setHeard,
    onMove: (move) =>
      setFeedback(
        move === san
          ? t("voiceInput.matched")
          : t("voiceInput.mismatch", { move }),
      ),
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
    <View style={{ gap: spacing.md }}>
      <Text style={{ color: colors.mutedForeground }}>
        {t("voiceInput.practiceHint")}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.muted }]}>
        <Text style={{ color: colors.mutedForeground }}>
          {index + 1} / {targets.length}
        </Text>
        <Text style={[styles.san, { color: colors.foreground }]}>{san}</Text>
        {examples
          .filter((e) => e.san === san && e.fen === fen)
          .map((e) => (
            <Text
              key={e.key}
              style={[styles.phrase, { color: colors.foreground }]}
            >
              {t(`voiceHelp.examples.${e.key}`)}
            </Text>
          ))}
      </View>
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
      <Button
        title={
          index + 1 === targets.length
            ? t("voiceInput.restartPractice")
            : t("voiceInput.nextExample")
        }
        variant="outline"
        onPress={next}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    padding: spacing.lg,
    gap: spacing.sm,
    borderRadius: borderRadius.md,
  },
  san: { fontFamily: monoFont, fontSize: fontSize.xl },
  phrase: { fontSize: fontSize.md, fontWeight: fontWeight.semibold },
});
