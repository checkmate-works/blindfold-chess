import { useImperativeHandle, type ReactNode, type Ref } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  Check,
  ChevronDown,
  Delete,
  Keyboard,
  Mic,
  MicOff,
  Volume2,
} from "lucide-react-native";
import { useNotationInput } from "@blindfold-chess/features/ai-game/notation-input/client";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import { Button, ListSection, SwitchRow } from "../../../components";
import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";
import type { VoiceInputSettings } from "../../voice-input/settings";
import type { VoicePanelStatus } from "../../voice-input/useVoicePanel";
import { voiceNoticeMessage } from "../../voice-input/voice-notice-message";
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
  onToggleMicrophone: () => void;
  settings: VoiceInputSettings;
  onSettingsChange: (changes: Partial<VoiceInputSettings>) => void;
  /** Opens the system settings, where a refused microphone is allowed. */
  onOpenSystemSettings: () => void;
};

type MoveInputDockProps = {
  fen: string;
  onSubmit: (move: AlgebraicNotation) => void;
  /** Called on every key that changes the typed move. */
  onEdit?: () => void;
  disabled: boolean;
  mode: InputDockMode;
  onModeChange: (mode: InputDockMode) => void;
  /** Absent where speech cannot be recognized: no microphone is offered. */
  voice?: MoveInputDockVoice;
  ref?: Ref<ButtonInputHandle>;
};

/**
 * The AI game's move input on a phone (指し手入力ドック): a fixed footer
 * with the keypad and the microphone, and above it the panel of the one
 * that is open.
 *
 * @description
 * The footer shows two labelled buttons while nothing is open. Once one
 * is, it becomes the two as tabs beside the typed move and its keys
 * (backspace for the keypad, submit for both), so the keypad's own last
 * row lives in the footer and the panel needs only its four key rows.
 * That keeps the panel and the footer as tall as the old keypad, and the
 * board above the same size.
 *
 * A panel stays open until its "Close" or its own tab is pressed again;
 * the other tab switches to the other panel, as only one is open at a
 * time. The screen keeps which one it was (`useInputDockMode`).
 *
 * The typed move is one field for both: a move heard while spoken moves
 * wait for the submit key appears there (`ref.setInput`), and switching
 * to the keypad lets the player correct it. Backspace held down empties
 * the field, as the old keypad's separate clear key did.
 */
export function MoveInputDock({
  fen,
  onSubmit,
  onEdit,
  disabled,
  mode,
  onModeChange,
  voice,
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
  const toggle = (target: InputDockMode) =>
    onModeChange(mode === target ? "closed" : target);
  const shown: InputDockMode = mode === "voice" && !voice ? "keys" : mode;

  return (
    <View>
      <View style={styles.panel}>
        {shown === "closed" && (
          <View
            style={[styles.emptyPanel, { borderColor: colors.panelBorder }]}
          >
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              {t("moveInputDock.choose")}
            </Text>
          </View>
        )}
        {shown === "keys" && (
          <>
            <PanelHeader
              title={t("moveInputDock.keys")}
              onClose={() => onModeChange("closed")}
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
              onClose={() => onModeChange("closed")}
            />
            <VoicePanel voice={voice} />
          </>
        )}
      </View>

      <View style={styles.footer}>
        {shown === "closed" ? (
          <>
            <ModeButton
              icon={<Keyboard size={22} color={colors.foreground} />}
              label={t("moveInputDock.keys")}
              onPress={() => onModeChange("keys")}
              testID="dock-open-keys"
            />
            {voice && (
              <ModeButton
                icon={<Mic size={22} color={colors.foreground} />}
                label={t("moveInputDock.voice")}
                onPress={() => onModeChange("voice")}
                testID="dock-open-voice"
              />
            )}
          </>
        ) : (
          <>
            <Tab
              label={t("moveInputDock.keys")}
              selected={shown === "keys"}
              onPress={() => toggle("keys")}
              testID="dock-tab-keys"
            >
              {(color) => <Keyboard size={22} color={color} />}
            </Tab>
            {voice && (
              <Tab
                label={
                  voice.listening || voice.status.kind === "starting"
                    ? t("voiceInput.stop")
                    : t("moveInputDock.voice")
                }
                selected={shown === "voice"}
                recording={shown === "voice" && voice.listening}
                onPress={() =>
                  shown === "voice"
                    ? voice.onToggleMicrophone()
                    : onModeChange("voice")
                }
                testID="dock-tab-voice"
              >
                {(color) => <Mic size={22} color={color} />}
              </Tab>
            )}
            <View
              style={[
                styles.field,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={FIELD_MAX_FONT_SCALE}
                testID="move-preview"
                style={[styles.fieldText, { color: colors.foreground }]}
              >
                {n.state.input}
              </Text>
            </View>
            {shown === "keys" && (
              <Key
                onPress={edit(n.backspace)}
                onLongPress={edit(n.clear)}
                disabled={disabled}
                label={t("moveInputDock.backspace")}
                action
              >
                <Delete size={ACTION_ICON_SIZE} color={colors.foreground} />
              </Key>
            )}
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
  onClose,
}: {
  title: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.panelHeader}>
      <Text
        maxFontSizeMultiplier={1.3}
        style={[styles.panelTitle, { color: colors.mutedForeground }]}
      >
        {title}
      </Text>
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

/** One of the two labelled buttons of the footer while nothing is open. */
function ModeButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [
        styles.modeButton,
        {
          borderColor: colors.border,
          backgroundColor: pressed ? colors.muted : colors.background,
        },
      ]}
    >
      {icon}
      <Text
        maxFontSizeMultiplier={1.3}
        style={[styles.modeLabel, { color: colors.foreground }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * A footer tab while a panel is open: filled when its panel is the open
 * one, red while the microphone records (the colour recording has
 * everywhere).
 */
function Tab({
  label,
  selected,
  recording = false,
  onPress,
  testID,
  children,
}: {
  label: string;
  selected: boolean;
  recording?: boolean;
  onPress: () => void;
  testID: string;
  children: (color: string) => ReactNode;
}) {
  const { colors } = useTheme();
  const fill = recording
    ? colors.destructive
    : selected
      ? colors.foreground
      : colors.background;
  const ink = recording || selected ? colors.page : colors.foreground;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      testID={testID}
      style={({ pressed }) => [
        styles.tab,
        {
          borderColor: recording || selected ? fill : colors.border,
          backgroundColor: pressed && !selected ? colors.muted : fill,
        },
      ]}
    >
      {children(ink)}
    </Pressable>
  );
}

function VoicePanel({ voice }: { voice: MoveInputDockVoice }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { status } = voice;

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
      body = status.retry
        ? `${voiceNoticeMessage(t, status.retry)}${t("moveInputDock.status.sayAgain")}`
        : t("moveInputDock.status.listeningHint");
      break;
    case "speaking":
      mark = "speaking";
      title = `「${status.text}」`;
      body = t("moveInputDock.status.speaking");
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
        <View
          style={[styles.statusMark, { backgroundColor: markFill }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {mark === "speaking" ? (
            <Volume2 size={26} color={markInk} />
          ) : mark === "off" ? (
            <MicOff size={26} color={markInk} />
          ) : (
            <Mic size={26} color={markInk} />
          )}
        </View>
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
      </View>
      <ListSection>
        <SwitchRow
          label={t("moveInputDock.autoSubmit")}
          value={voice.settings.autoSubmit}
          onChange={(autoSubmit) => voice.onSettingsChange({ autoSubmit })}
          testID="dock-auto-submit"
        />
        <SwitchRow
          label={t("voiceInput.speakAiMoves")}
          value={voice.settings.speakAiMoves}
          onChange={(speakAiMoves) => voice.onSettingsChange({ speakAiMoves })}
          testID="dock-speak-ai-moves"
        />
      </ListSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: {
    height: PANEL_HEIGHT,
    gap: spacing.sm,
  },
  emptyPanel: {
    flex: 1,
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: borderRadius.lg,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
  },
  emptyText: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  panelHeader: {
    height: PANEL_HEADER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  modeButton: {
    flex: 1,
    minHeight: FOOTER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
  },
  modeLabel: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  tab: {
    width: touchTarget.minSize,
    height: FOOTER_HEIGHT,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  field: {
    flex: 1,
    minWidth: 0,
    height: FOOTER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: "hidden",
  },
  fieldText: {
    flex: 1,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    fontFamily: monoFont,
  },
  voiceBody: {
    flex: 1,
  },
  voiceContent: {
    gap: spacing.sm,
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.xs,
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
