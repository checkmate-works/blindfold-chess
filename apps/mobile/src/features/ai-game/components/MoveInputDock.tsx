import {
  useEffect,
  useImperativeHandle,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import {
  AccessibilityInfo,
  Keyboard as SystemKeyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Delete,
  Keyboard,
  Mic,
  MicOff,
  Settings,
  Trash2,
  Volume2,
} from "lucide-react-native";
import { MAX_NOTATION_INPUT_LENGTH } from "@blindfold-chess/features/ai-game/notation-input";
import { useNotationInput } from "@blindfold-chess/features/ai-game/notation-input/client";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import {
  Button,
  InfoButton,
  ListRow,
  ListSection,
  SwitchRow,
} from "../../../components";
import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";
import {
  ListeningMeter,
  type VolumeSubscription,
} from "../../voice-input/ListeningMeter";
import { BottomSheet, useSheetWidth } from "../../../components/BottomSheet";
import { VoiceSettingsSections } from "../../voice-input/VoiceSettingsSections";
import type { VoiceInputSettings } from "../../voice-input/settings";
import type { VoicePanelStatus } from "../../voice-input/useVoicePanel";
import { KeyboardHelpSheet } from "../keyboard-help/KeyboardHelpSheet";
import { MoveInputGuide, type GuidePage } from "./MoveInputGuide";
import { VoiceHelpSheet } from "../../voice-input/VoiceHelpSheet";
import type { VoiceUnavailableReason } from "../../voice-input/voice-availability";
import { voiceNoticeMessage } from "../../voice-input/voice-notice-message";
import { voiceUnavailableMessage } from "../../voice-input/voice-unavailable-message";
import type { InputDockMode } from "../input-dock-mode";
import {
  ACTION_ICON_SIZE,
  Key,
  MoveKeyRows,
  type ButtonInputHandle,
} from "./ButtonInput";

/** The typed move in the footer's field, as `ButtonInput` caps its own. */
const FIELD_MAX_FONT_SCALE = 1.5;
const PANEL_HEADER_HEIGHT = 28;
/**
 * The panel's one height, whichever is open: its header and the keypad's
 * four rows (pieces, the two coordinate rows 8 apart, `+ = #` and the
 * castlings), with `MoveKeyRows`' 12pt between groups. Every mode keeps
 * it, so the board above never moves when the player switches.
 */
const PANEL_HEIGHT =
  PANEL_HEADER_HEIGHT +
  spacing.sm +
  touchTarget.minSize * 4 +
  spacing.sm +
  (spacing.sm + spacing.xs) * 2;
const FOOTER_HEIGHT = 56;
const STATUS_MARK_SIZE = 64;

/** The voice panel, where the device can recognize speech. */
export type MoveInputDockVoice = {
  status: VoicePanelStatus;
  listening: boolean;
  /** The microphone's input level while it listens. */
  subscribeVolume: VolumeSubscription;
  onToggleMicrophone: () => void;
  /**
   * Told when voice help, practice or settings opens and closes: the
   * microphone must be closed while it is up, since a player reading an
   * example aloud would play it.
   */
  onHelpOpenChange: (open: boolean) => void;
  settings: VoiceInputSettings;
  onSettingsChange: (changes: Partial<VoiceInputSettings>) => void;
  /** Opens the system settings, where a refused microphone is allowed. */
  onOpenSystemSettings: () => void;
};

/**
 * Voice input this device cannot use (`VoiceAvailability`), shown as a
 * dimmed microphone that explains why.
 */
export type MoveInputDockVoiceUnavailable = {
  reason: VoiceUnavailableReason;
  /**
   * Present where the reason may have gone away (Siri or Dictation
   * switched on since): pressing the microphone tries again.
   */
  onRetry?: () => void;
};

type MoveInputDockProps = {
  fen: string;
  onSubmit: (move: AlgebraicNotation) => void;
  /** Called on every key that changes the typed move. */
  onEdit?: () => void;
  disabled: boolean;
  mode: InputDockMode;
  onModeChange: (mode: InputDockMode) => void;
  /**
   * The voice panel where speech can be recognized. Never given together
   * with `voiceUnavailable`; with neither, no microphone is offered (a
   * build without speech recognition).
   */
  voice?: MoveInputDockVoice;
  /** Why speech cannot be recognized on this device, where it cannot. */
  voiceUnavailable?: MoveInputDockVoiceUnavailable;
  ref?: Ref<ButtonInputHandle>;
};

/**
 * The AI game's move input on a phone (指し手入力ドック): a fixed footer
 * with the keypad and the microphone, and above it the panel of the one
 * that is open.
 *
 * @description
 * The footer shows two round icon buttons while nothing is open, one per
 * panel. Once one is, it becomes the typed move and its keys (backspace
 * and submit), so the keypad's own last row lives in the footer and the
 * panel needs only its four key rows. That keeps the panel and the footer
 * as tall as the old keypad, and the board above the same size.
 *
 * A panel stays open until its "Close" is pressed. Only one is open at a
 * time: the panel's title switches to the other one, and the screen keeps
 * which one it was (`useInputDockMode`). The footer holds no switch of its
 * own, so the typed move has the footer's width.
 *
 * The typed move is one field for both: a move heard while spoken moves
 * wait for the submit key appears there (`ref.setInput`), and backspace
 * and the field's bin correct it under either panel. Backspace held down
 * also empties the field, as the old keypad's separate clear key did.
 *
 * The field is also a text field of the system keyboard, for a player who
 * would rather type a move than tap it out: tapping it brings the system
 * keyboard up over the panel, and its return key submits. Focusing it
 * stops the microphone, so a move being typed is not overwritten by one
 * heard meanwhile; switching or closing the panel dismisses the system keyboard again. The game
 * screen's scroll view lifts the footer above the system keyboard
 * (`automaticallyAdjustKeyboardInsets` on iOS; Android resizes the window).
 *
 * The panel's title names the open panel with its icon and, where both
 * panels exist, switches to the other one, so the switch is also where
 * the player looks. In the voice panel the large status mark is the
 * microphone switch: it stops listening, or starts again after a pause.
 *
 * While the microphone is open the mark shows the input level
 * (`ListeningMeter`) in place of the microphone glyph, and the line under
 * "Listening" the words as the recognizer writes them, so the player sees
 * both that the voice arrives and what it is taken for before the move is
 * read. Under Reduce Motion the glyph stays.
 *
 * The "?" at the end of the status row opens how to say a move
 * (`VoiceHelpSheet`). The status line itself only asks for the move: one
 * example there read as the only phrase that works.
 *
 * While the dock is closed, its place holds the guide (`MoveInputGuide`):
 * a row each for the keypad and the voice, each with a single link, to its
 * help (`KeyboardHelpSheet`, `VoiceHelpSheet`). The practice is reached
 * only from the help's pages and opens inside the same help sheet, which
 * keeps whether it is open: the dock only knows which help is up (`guide`).
 * Separate links to the help and the practice let a player who went to
 * practise skip how to write a move, and one who read the help miss the
 * practice. Because the voice help stays open through its practice, the
 * microphone's suspension for the voice help (`guide === "voice"`) covers
 * the practice with no case of its own. The microphone is suspended only
 * for the voice help and the settings: the keyboard help opens only from
 * the closed dock, where the microphone is not open.
 *
 * Where the device cannot use voice input (`voiceUnavailable`: no
 * microphone, Android before 13, no on-device recognition) the microphone
 * stays, dimmed but pressable: without it a player would have nowhere to
 * learn that voice input exists and why it does not work here. Pressing it
 * opens the voice panel's place, its header unchanged, with the reason as
 * its body (`VoiceUnavailablePanel`). Not a snackbar or a sheet: the voice
 * panel is where a refused language was already reported, the microphone
 * to try again belongs there, and the panel's height keeps the board still.
 */
export function MoveInputDock({
  fen,
  onSubmit,
  onEdit,
  disabled,
  mode,
  onModeChange,
  voice,
  voiceUnavailable,
  ref,
}: MoveInputDockProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const n = useNotationInput({ fen, onSubmit });
  const { clear, setInput } = n;
  useImperativeHandle(ref, () => ({ clear, setInput }), [clear, setInput]);
  const edit =
    <A extends unknown[]>(action: (...args: A) => void) =>
    (...args: A) => {
      onEdit?.();
      action(...args);
    };
  const canSubmit = n.isSubmittable && !disabled;
  const submit = () => {
    if (canSubmit) onSubmit(n.state.input as AlgebraicNotation);
  };
  const changeMode = (next: InputDockMode) => {
    SystemKeyboard.dismiss();
    onModeChange(next);
  };
  const shown: InputDockMode =
    mode === "voice" && !voice && !voiceUnavailable ? "keys" : mode;
  const hasVoice = voice !== undefined || voiceUnavailable !== undefined;
  const [guide, setGuide] = useState<GuidePage | "settings" | null>(null);
  const onHelpOpenChange = voice?.onHelpOpenChange;
  const voiceGuideOpen = guide === "voice";
  const suspendVoice = voiceGuideOpen || guide === "settings";
  useEffect(() => {
    if (!suspendVoice || !onHelpOpenChange) return;
    onHelpOpenChange(true);
    return () => onHelpOpenChange(false);
  }, [suspendVoice, onHelpOpenChange]);
  const canPractice =
    !!voice &&
    voice.status.kind !== "speaking" &&
    voice.status.kind !== "waiting";
  const openGuide = (page: GuidePage | "settings") => {
    SystemKeyboard.dismiss();
    setGuide(page);
  };
  const microphoneOn =
    voice !== undefined &&
    (voice.listening || voice.status.kind === "starting");
  const stopMicrophoneForTyping = () => {
    if (shown === "voice" && microphoneOn) voice.onToggleMicrophone();
  };
  const typeMove = (text: string) => {
    onEdit?.();
    n.setInput(text.replace(/\s/g, ""));
  };
  const clearMove = () => {
    onEdit?.();
    n.clear();
  };

  return (
    <View>
      <View style={styles.panel}>
        {shown === "closed" && (
          <MoveInputGuide hasVoice={!!voice} open={openGuide} />
        )}
        {shown === "keys" && (
          <>
            <PanelHeader
              title={t("moveInputDock.keys")}
              icon={(color) => <Keyboard size={16} color={color} />}
              onSwitch={hasVoice ? () => changeMode("voice") : undefined}
              switchLabel={
                voiceUnavailable
                  ? t("moveInputDock.voiceUnavailable")
                  : t("moveInputDock.switchToVoice")
              }
              dimmed={voiceUnavailable !== undefined}
              onClose={() => changeMode("closed")}
            />
            <MoveKeyRows
              fen={fen}
              disabled={disabled}
              onChar={edit(n.appendChar)}
              onCastling={edit(n.appendCastling)}
            />
          </>
        )}
        {shown === "voice" && voice && (
          <>
            <PanelHeader
              title={t("moveInputDock.voice")}
              icon={(color) => <Mic size={16} color={color} />}
              onSwitch={() => changeMode("keys")}
              switchLabel={t("moveInputDock.switchToKeys")}
              onClose={() => changeMode("closed")}
            />
            <VoicePanel
              voice={voice}
              onHelp={() => openGuide("voice")}
              onSettings={() => openGuide("settings")}
            />
          </>
        )}
        {shown === "voice" && voiceUnavailable && (
          <>
            <PanelHeader
              title={t("moveInputDock.voice")}
              icon={(color) => <Mic size={16} color={color} />}
              onSwitch={() => changeMode("keys")}
              switchLabel={t("moveInputDock.switchToKeys")}
              onClose={() => changeMode("closed")}
            />
            <VoiceUnavailablePanel unavailable={voiceUnavailable} />
          </>
        )}
      </View>

      {voice && (
        <BottomSheet
          edgeToEdge
          visible={guide === "settings"}
          title={t("voiceInput.settingsTitle")}
          onClose={() => setGuide(null)}
        >
          <VoiceSettingsBody voice={voice} />
        </BottomSheet>
      )}
      <KeyboardHelpSheet
        visible={guide === "keys"}
        onClose={() => setGuide(null)}
      />
      {voice && (
        <VoiceHelpSheet
          visible={voiceGuideOpen}
          canPractice={canPractice}
          onClose={() => setGuide(null)}
        />
      )}
      <View style={styles.footer}>
        {shown === "closed" ? (
          <View style={styles.modeButtons}>
            <ModeButton
              label={t("moveInputDock.keys")}
              onPress={() => changeMode("keys")}
              testID="dock-open-keys"
            >
              <Keyboard size={24} color={colors.foreground} />
            </ModeButton>
            {hasVoice && (
              <ModeButton
                label={
                  voiceUnavailable
                    ? t("moveInputDock.voiceUnavailable")
                    : t("moveInputDock.voice")
                }
                onPress={() => changeMode("voice")}
                testID="dock-open-voice"
              >
                <Mic
                  size={24}
                  color={
                    voiceUnavailable
                      ? colors.mutedForeground
                      : colors.foreground
                  }
                />
              </ModeButton>
            )}
          </View>
        ) : (
          <>
            <View
              style={[
                styles.field,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            >
              <TextInput
                value={n.state.input}
                onChangeText={typeMove}
                onFocus={stopMicrophoneForTyping}
                onSubmitEditing={submit}
                submitBehavior="blurAndSubmit"
                returnKeyType="done"
                editable={!disabled}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                keyboardType="ascii-capable"
                maxLength={MAX_NOTATION_INPUT_LENGTH}
                maxFontSizeMultiplier={FIELD_MAX_FONT_SCALE}
                accessibilityLabel={t("moveInputDock.field")}
                testID="move-preview"
                style={[styles.fieldText, { color: colors.foreground }]}
              />
              {n.state.input.length > 0 && (
                <Pressable
                  onPress={clearMove}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityLabel={t("moveInputDock.clear")}
                  hitSlop={{ top: 6, bottom: 6, right: spacing.md }}
                  style={styles.clear}
                  testID="move-clear"
                >
                  <Trash2 size={20} color={colors.mutedForeground} />
                </Pressable>
              )}
            </View>
            <Key
              onPress={edit(n.backspace)}
              onLongPress={edit(n.clear)}
              disabled={disabled}
              label={t("moveInputDock.backspace")}
              testID="move-backspace"
              action
            >
              <Delete size={ACTION_ICON_SIZE} color={colors.foreground} />
            </Key>
            <Key
              onPress={submit}
              disabled={!canSubmit}
              label={t("buttonInput.action.submit")}
              testID="move-submit"
              action
              primary
            >
              <Check
                size={ACTION_ICON_SIZE}
                color={
                  canSubmit ? colors.primaryForeground : colors.mutedForeground
                }
              />
            </Key>
          </>
        )}
      </View>
    </View>
  );
}

function PanelHeader({
  title,
  icon,
  onSwitch,
  switchLabel,
  dimmed = false,
  onClose,
}: {
  title: string;
  icon: (color: string) => ReactNode;
  /** Absent where there is no other panel to switch to. */
  onSwitch?: () => void;
  switchLabel: string;
  /**
   * The other panel cannot be used here (voice on a device without it):
   * the switch stays pressable, in the muted ink, and leads to the reason.
   */
  dimmed?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const ink = onSwitch && !dimmed ? colors.linkPrimary : colors.mutedForeground;
  return (
    <View style={styles.panelHeader}>
      <Pressable
        onPress={onSwitch}
        disabled={!onSwitch}
        accessibilityRole={onSwitch ? "button" : "header"}
        accessibilityLabel={onSwitch ? switchLabel : title}
        hitSlop={{ top: 8, bottom: 8 }}
        style={styles.switch}
        testID="dock-switch"
      >
        {icon(ink)}
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.panelTitle, { color: ink }]}
        >
          {title}
        </Text>
        {onSwitch && <ArrowLeftRight size={14} color={ink} />}
      </Pressable>
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t("moveInputDock.close")}
        hitSlop={{ top: 8, bottom: 8 }}
        style={styles.close}
        testID="dock-close"
      >
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.closeText, { color: colors.linkPrimary }]}
        >
          {t("moveInputDock.close")}
        </Text>
        <ChevronDown size={16} color={colors.linkPrimary} />
      </Pressable>
    </View>
  );
}

/**
 * One of the round buttons of the footer while nothing is open. The icon
 * alone names the panel: the guide above describes the input methods.
 */
function ModeButton({
  label,
  onPress,
  testID,
  children,
}: {
  label: string;
  onPress: () => void;
  testID: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.modeButton,
        {
          borderColor: colors.border,
          backgroundColor: pressed ? colors.muted : colors.background,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}

function VoiceSettingsBody({ voice }: { voice: MoveInputDockVoice }) {
  // Constrain the rows before measuring their captions in the native sheet.
  // Otherwise long text can push the switches past the clipped card edge.
  const width = useSheetWidth();
  return (
    <View style={{ width, paddingHorizontal: spacing.lg, gap: spacing.lg }}>
      <VoiceSettingsSections
        settings={voice.settings}
        onChange={voice.onSettingsChange}
      />
    </View>
  );
}

function VoicePanel({
  voice,
  onHelp,
  onSettings,
}: {
  voice: MoveInputDockVoice;
  onHelp: () => void;
  onSettings: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { status } = voice;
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

  let title: string;
  let body: string;
  let mark: "recording" | "speaking" | "idle" | "off" = "idle";
  switch (status.kind) {
    case "starting":
      title = t("moveInputDock.status.starting");
      body = t("moveInputDock.status.startingHint");
      break;
    case "listening":
      mark = "recording";
      title = t("moveInputDock.status.listening");
      body = status.heard
        ? t("moveInputDock.status.hearing", { heard: status.heard })
        : status.retry
          ? `${voiceNoticeMessage(t, status.retry)}${t("moveInputDock.status.sayAgain")}`
          : t("moveInputDock.status.listeningHint");
      break;
    case "speaking":
      mark = "speaking";
      title = `「${status.text}」`;
      body =
        status.source === "guide"
          ? t("voiceInput.guideTitle")
          : status.source === "own"
            ? t("voiceInput.readingOwn")
            : t("moveInputDock.status.speaking");
      break;
    case "waiting":
      title = t("moveInputDock.status.waiting");
      body = t("moveInputDock.status.waitingHint");
      break;
    case "confirm":
      title = t("moveInputDock.status.confirm", { move: status.move });
      body = t("moveInputDock.status.confirmHint");
      break;
    case "paused":
      mark = "off";
      title = status.notice
        ? voiceNoticeMessage(t, status.notice)
        : t("moveInputDock.status.paused");
      body = t("moveInputDock.status.pausedHint");
      break;
  }
  // The mark is the microphone switch: pressing it stops a session, or
  // starts one again after a pause.
  const markAction: "stop" | "start" | null =
    status.kind === "listening" || status.kind === "starting"
      ? "stop"
      : status.kind === "paused" || status.kind === "confirm"
        ? "start"
        : null;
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
    <ScrollView
      style={styles.voiceBody}
      contentContainerStyle={styles.voiceContent}
    >
      <View style={styles.status} accessibilityLiveRegion="polite">
        <Pressable
          onPress={markAction ? voice.onToggleMicrophone : undefined}
          disabled={!markAction}
          accessibilityRole={markAction ? "button" : undefined}
          accessibilityLabel={
            markAction === "stop"
              ? t("moveInputDock.stopListening")
              : markAction === "start"
                ? t("moveInputDock.startListening")
                : undefined
          }
          accessibilityElementsHidden={!markAction}
          importantForAccessibility={
            markAction ? "auto" : "no-hide-descendants"
          }
          testID="dock-status-mark"
          style={({ pressed }) => [
            styles.statusMark,
            { backgroundColor: markFill, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          {mark === "recording" && !reduceMotion ? (
            <ListeningMeter subscribe={voice.subscribeVolume} color={markInk} />
          ) : mark === "speaking" ? (
            <Volume2 size={26} color={markInk} />
          ) : mark === "off" ? (
            <MicOff size={26} color={markInk} />
          ) : (
            <Mic size={26} color={markInk} />
          )}
        </Pressable>
        <View style={styles.statusTexts}>
          <Text style={[styles.statusTitle, { color: colors.foreground }]}>
            {title}
          </Text>
          <Text style={[styles.statusBody, { color: colors.mutedForeground }]}>
            {body}
          </Text>
          {status.kind === "paused" &&
            status.notice?.kind === "permission-denied" && (
              <Button
                title={t("voiceInput.openSettings")}
                variant="outline"
                onPress={voice.onOpenSystemSettings}
                style={styles.statusAction}
              />
            )}
        </View>
        <InfoButton
          accessibilityLabel={t("voiceHelp.open")}
          onPress={onHelp}
          testID="dock-voice-help"
        />
      </View>

      <View style={styles.voiceSettings}>
        <ListSection>
          <SwitchRow
            label={t("voiceInput.autoSubmit")}
            value={voice.settings.autoSubmit}
            onChange={(autoSubmit) => voice.onSettingsChange({ autoSubmit })}
            testID="dock-auto-submit"
          />
          <ListRow
            title={t("voiceInput.moreSettings")}
            leading={<Settings size={20} color={colors.mutedForeground} />}
            onPress={onSettings}
          />
        </ListSection>
      </View>
    </ScrollView>
  );
}

/**
 * The voice panel's body where voice input cannot be used: the status row's
 * layout, with a crossed-out microphone, a title and why.
 *
 * The mark is a button only where trying again could work (`onRetry`);
 * elsewhere it is a picture, hidden from screen readers like the voice
 * panel's mark while it cannot be pressed. There is no "?" help, no voice
 * switches and no "Open Settings": `Linking.openSettings` opens only this
 * app's page of the Settings app, which holds neither Siri nor Dictation,
 * so the text names the Settings app instead.
 */
function VoiceUnavailablePanel({
  unavailable,
}: {
  unavailable: MoveInputDockVoiceUnavailable;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { reason, onRetry } = unavailable;
  return (
    <ScrollView
      style={styles.voiceBody}
      contentContainerStyle={styles.voiceContent}
    >
      <View style={styles.status} accessibilityLiveRegion="polite">
        <Pressable
          onPress={onRetry}
          disabled={!onRetry}
          accessibilityRole={onRetry ? "button" : undefined}
          accessibilityLabel={
            onRetry ? t("moveInputDock.tryVoiceAgain") : undefined
          }
          accessibilityElementsHidden={!onRetry}
          importantForAccessibility={onRetry ? "auto" : "no-hide-descendants"}
          testID="dock-status-mark"
          style={({ pressed }) => [
            styles.statusMark,
            { backgroundColor: colors.muted, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <MicOff size={26} color={colors.foreground} />
        </Pressable>
        <View style={styles.statusTexts}>
          <Text style={[styles.statusTitle, { color: colors.foreground }]}>
            {t("voiceInput.unavailable.title")}
          </Text>
          <Text style={[styles.statusBody, { color: colors.mutedForeground }]}>
            {voiceUnavailableMessage(
              t,
              reason,
              onRetry !== undefined,
              Platform.OS,
            )}
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: {
    height: PANEL_HEIGHT,
    gap: spacing.sm,
  },
  panelHeader: {
    height: PANEL_HEADER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  switch: {
    height: PANEL_HEADER_HEIGHT,
    minWidth: touchTarget.minSize,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  panelTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  close: {
    height: PANEL_HEADER_HEIGHT,
    minWidth: touchTarget.minSize,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 2,
  },
  closeText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  footer: {
    marginTop: spacing.sm,
    minHeight: FOOTER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  modeButtons: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.lg,
  },
  modeButton: {
    width: FOOTER_HEIGHT,
    height: FOOTER_HEIGHT,
    borderRadius: FOOTER_HEIGHT / 2,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  field: {
    flex: 1,
    minWidth: 0,
    height: FOOTER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: "hidden",
  },
  fieldText: {
    flex: 1,
    alignSelf: "stretch",
    padding: 0,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    fontFamily: monoFont,
  },
  clear: {
    height: FOOTER_HEIGHT,
    justifyContent: "center",
    paddingLeft: spacing.sm,
  },
  voiceBody: {
    flex: 1,
  },
  voiceContent: {
    flexGrow: 1,
    gap: spacing.sm,
  },
  // Match the footer margin above the settings, then split any spare
  // height evenly around the group. Long status messages can still scroll.
  voiceSettings: {
    flexGrow: 1,
    justifyContent: "center",
  },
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
