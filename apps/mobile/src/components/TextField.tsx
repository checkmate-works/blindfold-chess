import { forwardRef, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { TextInputInstance, TextInputProps } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import {
  useTheme,
  borderRadius,
  fontWeight,
  spacing,
  touchTarget,
} from "../theme";

/**
 * Whether the field must be filled, shown as a pill after the label. The
 * caller passes the translated word, so the field stays free of i18n.
 */
export type TextFieldRequirement = {
  kind: "required" | "optional";
  text: string;
};

/**
 * A line about what happens to the value later (it can never be changed,
 * or it can be changed any time), drawn under the description with an
 * icon. `warning` is red.
 */
export type TextFieldNote = {
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: "neutral" | "warning";
};

type Props = TextInputProps & {
  label: string;
  requirement?: TextFieldRequirement;
  /** Shown between the label and the field: what the value is for. */
  description?: string;
  note?: TextFieldNote;
  /** Shown under the field; red when `error`. */
  hint?: string;
  /**
   * A link on the line under the hint, at the hint's own size: a fix the
   * user may take ("Use gmail.com" under "Did you mean …@gmail.com?").
   * Drawn only with a `hint`.
   */
  hintAction?: TextFieldHintAction;
  error?: boolean;
};

/** A link drawn under the hint as plain words, not a button. */
export type TextFieldHintAction = {
  title: string;
  onPress: () => void;
};

/**
 * A labelled text input for forms (sign-in, username, …).
 *
 * @description
 * Sizes: label 15pt weight 600; the field is padded 11 vertical / 12
 * horizontal with 16pt text and an 8pt corner; the description, the note
 * and the hint are 13pt. The description says what the value is for and
 * sits above the field, where it is read before typing; the hint says what
 * may be typed and sits below, where an error replaces it. A
 * `hintAction` is a `linkPrimary` link at the same 13pt on the line under
 * the hint, so an offered fix reads as part of the hint instead of as a
 * second button competing with the form's own. It takes a line of its own
 * because Japanese text may break between any two characters: run on after
 * the hint, "gmail.com に直す" split as "に直" / "す" at the line's end.
 *
 * In a form whose fields are not all required, each says which it is with
 * a pill after the label (`requirement`): soft red for required, as
 * forms commonly mark it, and grey for optional. The pill is a tinted
 * fill with dark red text, so it stays apart from a red `warning` note,
 * which is plain red text.
 * A `note` about the value's future (the username can never be changed,
 * the display name can) is a line of its own under the description,
 * behind an icon and at the description's size, so it reads as part of
 * the field rather than as a heading level with the label. Every field of
 * a form gives its note the same place, so two notes compare at a glance.
 *
 * The field's border is `colors.border` — a step darker than the
 * `panelBorder` around panels, so a field still reads as something to type
 * into when it sits on a white panel. While focused the border turns
 * `colors.primary`; `error` wins over focus and keeps it `destructive`, so
 * the mistake stays visible while it is being fixed. An error's hint is
 * announced when it appears: Android through the hint's live region, iOS,
 * which has no live regions, by telling VoiceOver directly. A form's error
 * that no one field owns is a `FormError` instead. The caller's own
 * `onFocus` / `onBlur` still run, and the ref is forwarded to the
 * `TextInput`.
 */
export const TextField = forwardRef<TextInputInstance, Props>(
  function TextField(
    {
      label,
      requirement,
      description,
      note,
      hint,
      hintAction,
      error = false,
      style,
      onFocus,
      onBlur,
      ...input
    },
    ref,
  ) {
    const { colors } = useTheme();
    const [focused, setFocused] = useState(false);
    const errorMessage = error && hint ? hint : null;
    useEffect(() => {
      if (errorMessage !== null && Platform.OS === "ios") {
        AccessibilityInfo.announceForAccessibility(errorMessage);
      }
    }, [errorMessage]);
    const borderColor = error
      ? colors.destructive
      : focused
        ? colors.primary
        : colors.border;
    return (
      <View style={styles.field}>
        <FieldHeader
          label={label}
          requirement={requirement}
          description={description}
          note={note}
        />
        <TextInput
          ref={ref}
          accessibilityLabel={
            requirement ? `${label}, ${requirement.text}` : label
          }
          accessibilityHint={
            [description, note?.text, hint].filter(Boolean).join(" ") ||
            undefined
          }
          underlineColorAndroid="transparent"
          placeholderTextColor={colors.mutedForeground}
          style={[
            styles.input,
            {
              color: colors.foreground,
              backgroundColor: colors.card,
              borderColor,
            },
            style,
          ]}
          {...input}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {hint ? (
          <View>
            <Text
              accessibilityLiveRegion={error ? "polite" : "none"}
              style={[
                styles.hint,
                { color: error ? colors.destructive : colors.mutedForeground },
              ]}
            >
              {hint}
            </Text>
            {hintAction ? (
              <Text
                accessibilityRole="link"
                onPress={hintAction.onPress}
                style={[
                  styles.hint,
                  styles.hintAction,
                  { color: colors.linkPrimary },
                ]}
              >
                {hintAction.title}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  },
);

type FieldHeaderProps = {
  label: string;
  requirement?: TextFieldRequirement;
  description?: string;
  note?: TextFieldNote;
};

/**
 * What a form field shows above its control: the label with its
 * requirement pill, the description and the note, as `TextField` draws
 * them. Exported for a field whose control is not a text input (a picker
 * that opens a sheet), so it reads as one more field of the same form.
 */
export function FieldHeader({
  label,
  requirement,
  description,
  note,
}: FieldHeaderProps) {
  const { colors } = useTheme();
  const noteColor =
    note?.tone === "warning" ? colors.destructive : colors.mutedForeground;
  return (
    <>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: colors.foreground }]}>
          {label}
        </Text>
        {requirement ? (
          <View
            testID={`requirement-${requirement.kind}`}
            style={[
              styles.pill,
              {
                backgroundColor:
                  requirement.kind === "required"
                    ? colors.destructiveSoft
                    : colors.muted,
              },
            ]}
          >
            <Text
              style={[
                styles.pillText,
                {
                  color:
                    requirement.kind === "required"
                      ? colors.destructiveSoftForeground
                      : colors.mutedForeground,
                },
              ]}
            >
              {requirement.text}
            </Text>
          </View>
        ) : null}
      </View>
      {description ? (
        <Text style={[styles.hint, { color: colors.mutedForeground }]}>
          {description}
        </Text>
      ) : null}
      {note ? (
        <View style={styles.note}>
          <Ionicons
            name={note.icon}
            size={14}
            color={noteColor}
            style={styles.noteIcon}
          />
          <Text style={[styles.hint, styles.noteText, { color: noteColor }]}>
            {note.text}
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.xs + 2,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  label: {
    fontSize: 15,
    fontWeight: fontWeight.semibold,
  },
  pill: {
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pillText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: fontWeight.bold,
  },
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
  },
  noteIcon: {
    // Centres the 14pt icon on the first 18pt line of the text.
    marginTop: 2,
  },
  noteText: {
    flexShrink: 1,
  },
  input: {
    minHeight: touchTarget.actionSize,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
  },
  hintAction: {
    alignSelf: "flex-start",
  },
});

/**
 * The box `TextField` draws around its input (border width, corner, padding,
 * minimum height), for a field whose control is a button rather than an
 * input; the caller adds the colours.
 */
export const fieldControlStyle = styles.input;
