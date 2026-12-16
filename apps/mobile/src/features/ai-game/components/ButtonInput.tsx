import { useImperativeHandle, type ReactNode, type Ref } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Check, Delete, Mic, Trash2 } from "lucide-react-native";

import {
  ANNOTATION_BUTTONS,
  CASTLING_BUTTONS,
  PIECE_BUTTONS,
  type NotationChar,
} from "@blindfold-chess/features/ai-game/notation-input";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";
import { useNotationInput } from "@blindfold-chess/features/ai-game/notation-input/client";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import { CoordinateInput } from "../../../components";
import { useGamePreferences } from "../../../lib/game-preferences";
import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";
import { ChessPiece } from "./ChessPiece";

/**
 * How far the key labels follow the system text size. The keypad is a
 * fixed grid of 44pt keys (narrower still when a row shares out the width),
 * and growing the keys would push the pad off a phone's screen, so the
 * labels are capped instead: at 1.3x the 18pt letters still sit inside a
 * key, where the accessibility sizes would run past its border. Each key
 * also carries its name as an accessibility label for screen readers.
 */
const KEY_LABEL_MAX_FONT_SCALE = 1.3;
/**
 * The typed move in its 56pt field beside the action keys. The field
 * shares its row with three 56pt keys, so it cannot widen; at 1.5x the
 * longest move ("exd8=Q+") still fits on its one line.
 */
const PREVIEW_MAX_FONT_SCALE = 1.5;
/**
 * The same cap while the field also holds the microphone key, which takes
 * 44pt of its width: the longest move then fits up to 1.2x.
 */
const PREVIEW_WITH_VOICE_MAX_FONT_SCALE = 1.2;

/** What a screen can do to the keypad from outside. */
export type ButtonInputHandle = {
  /**
   * Empties the field, for the "Edit" action on the snackbar that says the
   * move was rejected.
   */
  clear: () => void;
  /**
   * Puts a whole move in the field, as if it had been typed: a move that
   * was spoken, left there for the player to send or correct.
   */
  setInput: (move: string) => void;
};

/**
 * The microphone key of a screen that takes spoken moves
 * (`useVoiceMoveInput`). The keypad only draws it: what is heard comes
 * back through `ref.setInput` or is played by the screen.
 */
export type ButtonInputVoice = {
  listening: boolean;
  onToggle: () => void;
};

type ButtonInputProps = {
  fen: string;
  /**
   * Gets the typed move. The field keeps it until `fen` changes, so a move
   * the screen refuses stays there to be looked at and corrected.
   */
  onSubmit: (move: AlgebraicNotation) => void;
  disabled?: boolean;
  /**
   * Called on every key that changes the typed move (not on submit, nor on
   * `ref.clear`).
   */
  onEdit?: () => void;
  ref?: Ref<ButtonInputHandle>;
  /**
   * For a help picture: the field shows `input` instead of what was typed,
   * and submit is lit when `submittable`. The keys still work, but a
   * picture takes no touches.
   */
  demo?: { input: string; submittable: boolean };
  /** Present where moves can be spoken; adds the microphone key. */
  voice?: ButtonInputVoice;
};

const PIECE_ICON_SIZE = 24;
const ACTION_ICON_SIZE = 20;

/**
 * The SAN keypad, laid out like the web's `ButtonInput`: piece letters and
 * ×, the file row, the rank row, `+ = #` with the two castlings, then the
 * typed move with backspace, clear and submit.
 *
 * @description
 * Every key appends its characters to one string, which is what submit
 * sends. Nothing is staged or toggled, so there is no separate
 * disambiguation step: `Nbd2` or `R1e2` is typed key by key like any other
 * move, the same way on both apps.
 *
 * An accepted move changes `fen`, which clears the input. A move the
 * screen refuses stays in the field, so what was sent is still in front
 * of the player when the screen names it; the screen's snackbar carries
 * "Edit", which empties the field through `ref.clear` for the next try,
 * while backspace still serves the typo that only wants one key changed.
 *
 * The piece icons take the colour of the side to move, read from `fen`,
 * because whoever is typing is always that side.
 *
 * With `voice`, a microphone key sits at the end of the field, where
 * search fields keep theirs: a spoken move is another way to fill the
 * field, and none of the key rows has 44pt to spare on a phone. While the
 * microphone is open the field says so in place of the move and the
 * microphone turns red, the colour recording has everywhere.
 */
export function ButtonInput({
  fen,
  onSubmit,
  disabled = false,
  onEdit,
  ref,
  demo,
  voice,
}: ButtonInputProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { preferences } = useGamePreferences();
  const showIcons = preferences.buttonInputPieceLabel !== "text";
  const pieceColor = isBlackToMoveFromFen(fen) ? "b" : "w";

  const n = useNotationInput({ fen, onSubmit });
  const { clear, setInput } = n;
  useImperativeHandle(ref, () => ({ clear, setInput }), [clear, setInput]);
  // Every editing key goes through here so the caller can drop a message
  // about the move being edited.
  const edit =
    <A extends unknown[]>(action: (...args: A) => void) =>
    (...args: A) => {
      onEdit?.();
      action(...args);
    };
  const input = demo?.input ?? n.state.input;
  const canSubmit = (demo?.submittable ?? n.isSubmittable) && !disabled;
  const submit = () => {
    if (!canSubmit) return;
    onSubmit(input as AlgebraicNotation);
  };

  return (
    <View style={styles.container}>
      {/* Row 1: pieces + capture */}
      <View style={styles.row}>
        {PIECE_BUTTONS.map(({ char, type, labelKey }) => (
          <Key
            key={char}
            onPress={edit(() => n.appendChar(char))}
            disabled={disabled}
            label={t(`buttonInput.piece.${labelKey}`)}
            testID={`move-piece-${char}`}
            fill
          >
            {showIcons ? (
              <ChessPiece
                type={type}
                color={pieceColor}
                size={PIECE_ICON_SIZE}
              />
            ) : (
              <KeyText>{char}</KeyText>
            )}
          </Key>
        ))}
        <Key
          onPress={edit(() => n.appendChar("x"))}
          disabled={disabled}
          label={t("buttonInput.symbol.capture")}
          testID="move-capture"
          fill
        >
          <KeyText>×</KeyText>
        </Key>
      </View>

      {/* Rows 2-3: files, ranks */}
      <CoordinateInput
        onFilePress={edit((file: string) => n.appendChar(file as NotationChar))}
        onRankPress={edit((rank: string) => n.appendChar(rank as NotationChar))}
        disabled={disabled}
      />

      {/* Row 4: annotations + castling */}
      <View style={[styles.row, styles.annotationRow]}>
        <View style={styles.group}>
          {ANNOTATION_BUTTONS.map(({ char, labelKey }) => (
            <Key
              key={char}
              onPress={edit(() => n.appendChar(char))}
              disabled={disabled}
              label={t(`buttonInput.symbol.${labelKey}`)}
            >
              <KeyText>{char}</KeyText>
            </Key>
          ))}
        </View>
        <View style={styles.group}>
          {CASTLING_BUTTONS.map(({ move, labelKey }) => (
            <Key
              key={move}
              onPress={edit(() => n.appendCastling(move))}
              disabled={disabled}
              label={t(`buttonInput.castling.${labelKey}`)}
              wide
            >
              <KeyText small>{move}</KeyText>
            </Key>
          ))}
        </View>
      </View>

      {/* Row 5: typed move + backspace + clear + submit */}
      <View style={[styles.row, styles.actionRow]}>
        <View
          style={[
            styles.preview,
            { backgroundColor: colors.background, borderColor: colors.border },
          ]}
        >
          {voice?.listening ? (
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={PREVIEW_WITH_VOICE_MAX_FONT_SCALE}
              accessibilityLiveRegion="polite"
              style={[styles.listeningText, { color: colors.mutedForeground }]}
            >
              {t("voiceInput.listening")}
            </Text>
          ) : (
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={
                voice
                  ? PREVIEW_WITH_VOICE_MAX_FONT_SCALE
                  : PREVIEW_MAX_FONT_SCALE
              }
              testID="move-preview"
              style={[styles.previewText, { color: colors.foreground }]}
            >
              {input}
            </Text>
          )}
          {voice && (
            <Pressable
              onPress={voice.onToggle}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={
                voice.listening ? t("voiceInput.stop") : t("voiceInput.start")
              }
              accessibilityState={{ disabled, selected: voice.listening }}
              testID="move-voice"
              style={({ pressed }) => [
                styles.voiceKey,
                {
                  backgroundColor: pressed ? colors.muted : "transparent",
                  opacity: disabled ? 0.5 : 1,
                },
              ]}
            >
              <Mic
                size={ACTION_ICON_SIZE}
                color={voice.listening ? colors.destructive : colors.foreground}
              />
            </Pressable>
          )}
        </View>
        <Key
          onPress={edit(n.backspace)}
          disabled={disabled}
          label={t("buttonInput.action.backspace")}
          action
        >
          <Delete size={ACTION_ICON_SIZE} color={colors.foreground} />
        </Key>
        <Key
          onPress={edit(n.clear)}
          disabled={disabled}
          label={t("buttonInput.action.clear")}
          action
        >
          <Trash2 size={ACTION_ICON_SIZE - 2} color={colors.foreground} />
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
      </View>
    </View>
  );
}

/**
 * One keypad key. While pressed only its fill changes (the app's flat
 * look); a disabled key fades to half, like the web's `disabled:opacity-50`.
 */
function Key({
  onPress,
  disabled,
  label,
  testID,
  fill,
  wide,
  action,
  primary,
  children,
}: {
  onPress: () => void;
  disabled: boolean;
  label: string;
  testID?: string;
  /** Takes an equal share of the row, capped at the touch target. */
  fill?: boolean;
  /** Sized to its label (the castling keys). */
  wide?: boolean;
  /** The larger keys beside the typed move. */
  action?: boolean;
  /** The submit key. */
  primary?: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.key,
        fill && styles.keyFill,
        wide && styles.keyWide,
        action && styles.keyAction,
        {
          borderColor: colors.border,
          backgroundColor: primary
            ? disabled
              ? colors.muted
              : pressed
                ? colors.primaryPressed
                : colors.primary
            : pressed
              ? colors.muted
              : colors.background,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}

function KeyText({ small, children }: { small?: boolean; children: string }) {
  const { colors } = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={KEY_LABEL_MAX_FONT_SCALE}
      style={[
        styles.keyText,
        small && styles.keyTextSmall,
        { color: colors.foreground },
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  // The web's `flex flex-col gap-3`.
  container: {
    gap: spacing.sm + spacing.xs,
  },
  // The web's `flex gap-2 justify-center`.
  row: {
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "center",
  },
  // The web's `gap-4` between the annotation and castling groups.
  annotationRow: {
    gap: spacing.md,
    alignItems: "center",
  },
  group: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  // The web's `mt-2 items-center`.
  actionRow: {
    marginTop: spacing.sm,
    alignItems: "center",
  },
  // The web's `w-11 h-11 rounded-md border`.
  key: {
    width: touchTarget.minSize,
    height: touchTarget.minSize,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  keyFill: {
    flex: 1,
    minWidth: 0,
    maxWidth: touchTarget.minSize,
  },
  // The web's `px-3`.
  keyWide: {
    width: "auto",
    minWidth: touchTarget.minSize,
    paddingHorizontal: spacing.md,
  },
  // The web's `w-14 h-14 rounded-lg`.
  keyAction: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.md,
  },
  keyText: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  keyTextSmall: {
    fontSize: fontSize.xs,
  },
  // The web's `px-4 h-14 rounded-lg font-mono text-lg`.
  preview: {
    flex: 1,
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: "hidden",
  },
  previewText: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    fontFamily: monoFont,
    flex: 1,
    marginRight: spacing.md,
  },
  listeningText: {
    fontSize: fontSize.sm,
    flex: 1,
  },
  // Inside the field, as tall as it and a touch target wide. The text
  // before it gives up its right margin so the two do not drift apart.
  voiceKey: {
    width: touchTarget.minSize,
    alignSelf: "stretch",
    marginLeft: -spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
});
