import { useEffect, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Mic, MicOff, Volume2 } from "lucide-react-native";
import { useLiveRegion } from "../../lib/live-region";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import { ListeningMeter, type VolumeSubscription } from "./ListeningMeter";

/** The round mark's diameter; also the row's height at the default text size. */
const STATUS_MARK_SIZE = 64;
const MARK_GLYPH_SIZE = 26;

type VoiceStatusRowProps = {
  /** What the round mark shows. */
  mark: "recording" | "speaking" | "idle" | "off";
  title: string;
  body: string;
  /** Present where pressing the mark does something; absent, the mark is a picture hidden from screen readers. */
  onPressMark?: () => void;
  /** The mark's accessibility label; required with `onPressMark`. */
  markLabel?: string;
  /** The input level for the meter drawn while `mark` is "recording". Without it the microphone glyph stays. */
  subscribeVolume?: VolumeSubscription;
  /** Drawn under the texts (the "Open Settings" button). */
  action?: ReactNode;
  /** Drawn at the row's end (the dock's "?"). */
  trailing?: ReactNode;
  markTestID?: string;
};

/**
 * Voice Status Row (音声の状態行): a large round mark, a title and a body
 * line telling what the microphone is doing, an optional action under the
 * texts and an optional part at the row's end.
 *
 * @description
 * The move input dock's voice panel (`MoveInputDock`, on every screen that
 * asks for a move, also where voice input is unavailable) and the voice
 * practice (`VoicePractice`) draw this one component rather than
 * look-alikes, so what the player presses in the practice is what they
 * press when entering a move, as the keyboard practice uses the
 * game's own keypad (`ButtonInput`). A copy of the look would drift: a fix
 * made to one would not reach the other.
 *
 * The mark is the microphone switch: where `onPressMark` is given, pressing
 * it starts or stops listening (or tries again), and it is a button with
 * `markLabel`. Without it the mark is only a picture, hidden from screen
 * readers, since nothing happens on a press. While `mark` is "recording" it
 * shows the input level (`ListeningMeter`) in place of the microphone
 * glyph, so the player sees that the voice reaches the recognizer; under
 * Reduce Motion the glyph stays. These live here so the game and the
 * practice behave alike.
 *
 * The mark sets the row's height. Title and body are always one each,
 * never empty, and at the default text size a two-line title and a
 * one-line body (about 61pt) fit beside the 64pt mark, so swapping the
 * texts (listening starts, the words heard arrive, a verdict replaces
 * them) does not change the row's height and a sheet sized to its content
 * does not grow and push its cards up. Only `action` ("Open Settings"
 * after the microphone was refused) makes the row taller: it is rare and
 * adds something to press, so the growth is accepted. The row is never
 * given a fixed height, so larger system text sizes still wrap and grow it.
 *
 * The row is a polite live region (`useLiveRegion`). On Android the
 * region reads the row's new texts as the state changes, as it always has;
 * that has not been tried with TalkBack on a device, so it is left as is.
 * On iOS only the title is announced, and nothing while listening
 * (`mark === "recording"`): the body carries the words being recognized,
 * which change several times a second and would never stop being read,
 * and VoiceOver reading the listening title aloud with the microphone
 * open would be heard by the recognizer and could be taken for a move. That the microphone
 * opened is already felt (`microphoneReadyHaptics`).
 */
export function VoiceStatusRow({
  mark,
  title,
  body,
  onPressMark,
  markLabel,
  subscribeVolume,
  action,
  trailing,
  markTestID,
}: VoiceStatusRowProps) {
  const { colors } = useTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!cancelled) setReduceMotion(reduce);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const liveRegion = useLiveRegion(mark === "recording" ? null : title);

  const pressable = onPressMark !== undefined;
  const markFill =
    mark === "recording"
      ? colors.destructive
      : mark === "speaking"
        ? colors.primary
        : colors.muted;
  const markInk =
    mark === "recording" || mark === "speaking"
      ? colors.primaryForeground
      : colors.foreground;

  return (
    <View style={styles.status} {...liveRegion}>
      <Pressable
        onPress={onPressMark}
        disabled={!pressable}
        accessibilityRole={pressable ? "button" : undefined}
        accessibilityLabel={pressable ? markLabel : undefined}
        accessibilityElementsHidden={!pressable}
        importantForAccessibility={pressable ? "auto" : "no-hide-descendants"}
        testID={markTestID}
        style={({ pressed }) => [
          styles.statusMark,
          { backgroundColor: markFill, opacity: pressed ? 0.7 : 1 },
        ]}
      >
        {mark === "recording" && subscribeVolume && !reduceMotion ? (
          <ListeningMeter subscribe={subscribeVolume} color={markInk} />
        ) : mark === "speaking" ? (
          <Volume2 size={MARK_GLYPH_SIZE} color={markInk} />
        ) : mark === "off" ? (
          <MicOff size={MARK_GLYPH_SIZE} color={markInk} />
        ) : (
          <Mic size={MARK_GLYPH_SIZE} color={markInk} />
        )}
      </Pressable>
      <View style={styles.statusTexts}>
        <Text style={[styles.statusTitle, { color: colors.foreground }]}>
          {title}
        </Text>
        <Text style={[styles.statusBody, { color: colors.mutedForeground }]}>
          {body}
        </Text>
        {action !== undefined && (
          <View style={styles.statusAction}>{action}</View>
        )}
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  statusMark: {
    width: STATUS_MARK_SIZE,
    height: STATUS_MARK_SIZE,
    borderRadius: STATUS_MARK_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  statusTexts: {
    flex: 1,
    gap: spacing.xs,
  },
  statusTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  statusBody: {
    fontSize: fontSize.sm,
  },
  statusAction: {
    alignSelf: "flex-start",
    marginTop: spacing.xs,
  },
});
