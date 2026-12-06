import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import type { ReactNode } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import * as Localization from "expo-localization";
import { useTranslation } from "react-i18next";

import { useTheme, fontSize, fontWeight, spacing, touchTarget } from "../theme";
import { BottomSheet } from "./BottomSheet";
import { ListRow, ListSection } from "./List";
import { stepOption } from "./step-option";
import {
  dateToTimeOfDay,
  formatTimeOfDay,
  timeOfDayToDate,
  type TimeOfDay,
} from "./time-of-day";

type SelectRowProps<T> = {
  label: string;
  options: readonly T[];
  /** The chosen option, compared by `===`; null selects nothing. */
  value: T | null;
  onChange: (value: T) => void;
  formatOption: (option: T) => string;
  /**
   * What the row shows as its current value, when that should differ from
   * the option's text in the sheet: a short form of a long option, or a word
   * for "none of the options" (the row shows nothing for a null `value`
   * otherwise). A long value squeezes the row's title.
   */
  valueLabel?: string;
  /** Optional note shown above the options in the sheet. */
  description?: string;
  /**
   * A line under the row's label, for what the current value means when
   * the value alone (a level number) says little.
   */
  subtitle?: string;
  /** A line under each option in the sheet, saying what it does. */
  describeOption?: (option: T) => string;
  /**
   * A leading element for an option (usually a `ListIcon`), drawn on each
   * of the sheet's rows and, for the chosen option, on the row itself.
   */
  renderLeading?: (option: T) => ReactNode;
  /** The sheet's options get `${optionTestID}-${option}`. */
  optionTestID?: string;
  testID?: string;
};

/**
 * A settings row showing a choice's current value; tapping it opens a
 * bottom sheet listing the options with a check on the chosen one, and
 * picking one closes the sheet. The pattern of the iOS Settings app's
 * detail lists and Android's single-choice dialogs, as a half-modal sheet.
 */
export function SelectRow<T>({
  label,
  options,
  value,
  onChange,
  formatOption,
  valueLabel,
  description,
  subtitle,
  describeOption,
  renderLeading,
  optionTestID,
  testID,
}: SelectRowProps<T>) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <>
      <ListRow
        title={label}
        subtitle={subtitle}
        leading={value === null ? undefined : renderLeading?.(value)}
        value={valueLabel ?? (value === null ? undefined : formatOption(value))}
        onPress={() => setOpen(true)}
        testID={testID}
      />
      <BottomSheet visible={open} onClose={() => setOpen(false)} title={label}>
        {description ? (
          <Text style={[styles.description, { color: colors.mutedForeground }]}>
            {description}
          </Text>
        ) : null}
        <ListSection>
          {options.map((option) => (
            <ListRow
              key={String(option)}
              title={formatOption(option)}
              subtitle={describeOption?.(option)}
              leading={renderLeading?.(option)}
              accessory={option === value ? "check" : "none"}
              onPress={() => {
                onChange(option);
                setOpen(false);
              }}
              testID={
                optionTestID ? `${optionTestID}-${String(option)}` : undefined
              }
            />
          ))}
        </ListSection>
      </BottomSheet>
    </>
  );
}

/** The minute steps both platforms' time pickers accept. */
export type MinuteInterval = 1 | 5 | 10 | 15 | 20 | 30;

type TimePickerRowProps = {
  label: string;
  /** 24-hour `HH:MM`. */
  value: TimeOfDay;
  /** Called with the new 24-hour `HH:MM`, only when it differs from `value`. */
  onChange: (value: TimeOfDay) => void;
  /** The step the time can be set in; every value given back is on it. */
  minuteInterval?: MinuteInterval;
  testID?: string;
};

/**
 * A settings row showing a time of day; tapping it opens the platform's own
 * time picker.
 *
 * @design Each platform's own picker
 *
 * - iOS: the wheel, in a bottom sheet opened from the row, as the Clock
 *   app's alarm and the Settings app's schedules set a time. The wheel
 *   style is the one iOS keeps `minuteInterval` in (the compact and inline
 *   styles drop it), and the time is handed back when the sheet closes, so
 *   turning the wheel saves once rather than at every stop.
 * - Android: Material's time dialog, which snaps to `minuteInterval` and
 *   hands the time back on OK; Cancel changes nothing.
 * - Web (screens looked at in a browser): the picker has no web build, so
 *   the row falls back to `SelectRow` over every step of the day.
 *
 * The row writes the time the way the device does (`8:30 PM` or `20:30`),
 * and the pickers follow the device's 12- or 24-hour setting too.
 */
export function TimePickerRow({
  label,
  value,
  onChange,
  minuteInterval = 1,
  testID,
}: TimePickerRowProps) {
  const { colors, isDark } = useTheme();
  const { i18n } = useTranslation();
  const [draft, setDraft] = useState<TimeOfDay | null>(null);
  const uses24HourClock =
    Localization.getCalendars()[0]?.uses24hourClock ?? true;
  const format = (time: TimeOfDay) =>
    formatTimeOfDay(time, i18n.language, uses24HourClock);
  const commit = (next: TimeOfDay) => {
    if (next !== value) onChange(next);
  };

  if (Platform.OS === "web") {
    return (
      <SelectRow
        label={label}
        options={stepsOfDay(minuteInterval)}
        value={value}
        onChange={commit}
        formatOption={format}
        testID={testID}
      />
    );
  }

  const open = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        mode: "time",
        value: timeOfDayToDate(value),
        is24Hour: uses24HourClock,
        minuteInterval,
        // Called on OK only; Cancel and a tap outside call onDismiss.
        onValueChange: (_event, date) => {
          commit(dateToTimeOfDay(date, minuteInterval));
        },
      });
    } else {
      setDraft(value);
    }
  };

  const close = () => {
    if (draft !== null) commit(draft);
    setDraft(null);
  };

  return (
    <>
      <ListRow
        title={label}
        value={format(value)}
        onPress={open}
        testID={testID}
      />
      {Platform.OS === "ios" ? (
        <BottomSheet visible={draft !== null} onClose={close} title={label}>
          <View style={styles.wheel}>
            <DateTimePicker
              mode="time"
              display="spinner"
              value={timeOfDayToDate(draft ?? value)}
              minuteInterval={minuteInterval}
              themeVariant={isDark ? "dark" : "light"}
              textColor={colors.foreground}
              onValueChange={(_event, date) => {
                setDraft(dateToTimeOfDay(date, minuteInterval));
              }}
              testID={testID ? `${testID}-picker` : undefined}
            />
          </View>
        </BottomSheet>
      ) : null}
    </>
  );
}

function stepsOfDay(minuteInterval: MinuteInterval): TimeOfDay[] {
  const steps: TimeOfDay[] = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += minuteInterval) {
    steps.push(dateToTimeOfDay(new Date(2000, 0, 1, 0, minutes)));
  }
  return steps;
}

type StepperRowProps<T extends number> = {
  label: string;
  /** Every value the setting takes, in ascending order. */
  options: readonly T[];
  /** May be off the list (an older stored setting); see `stepOption`. */
  value: T;
  onChange: (value: T) => void;
  /**
   * The value as the row shows it and, unless `formatSpokenValue` is given,
   * as screen readers read it. Keep it short: a long value squeezes the
   * label beside it onto two lines, since the buttons take their own room.
   */
  formatValue: (value: T) => string;
  /**
   * The value as screen readers read it, for a shown value that abbreviates
   * (`Lv 7 · 1920` read as "Level 7 (1920 ELO)").
   */
  formatSpokenValue?: (value: T) => string;
  /** The buttons get `${testID}-decrement` and `${testID}-increment`. */
  testID?: string;
};

/**
 * A settings row for a number on a short ordered scale (an engine level, a
 * number of seconds): the current value, then − and + buttons that move it
 * one step, the way iOS's stepper does. It replaces a `SelectRow` whose
 * sheet would list a dozen or more numbers in a row, where the player wants
 * "a little stronger", not to scan a list.
 *
 * @design One step per press, the whole row adjustable
 *
 * A button at the end of the scale is disabled rather than hidden, so the
 * pair never moves. VoiceOver and TalkBack read the row as one adjustable
 * element (label and value), and swiping up or down steps it, as with the
 * platforms' own steppers; the two buttons are not reached on their own.
 *
 * Each button is at least the platform's touch target (44pt / 48dp) square,
 * drawn side by side on one sunken pill, so the targets meet by their drawn
 * size, not by `hitSlop`.
 */
export function StepperRow<T extends number>({
  label,
  options,
  value,
  onChange,
  formatValue,
  formatSpokenValue,
  testID,
}: StepperRowProps<T>) {
  const { colors } = useTheme();
  const lower = stepOption(options, value, -1);
  const higher = stepOption(options, value, 1);
  const shown = formatValue(value);
  const spoken = formatSpokenValue?.(value) ?? shown;

  const step = (next: T | null) => {
    if (next !== null) onChange(next);
  };

  const button = (icon: "remove" | "add", next: T | null, suffix: string) => (
    <Pressable
      onPress={() => step(next)}
      disabled={next === null}
      accessible={false}
      importantForAccessibility="no"
      style={({ pressed }) => [
        styles.stepperButton,
        pressed && { backgroundColor: colors.muted },
      ]}
      testID={testID ? `${testID}-${suffix}` : undefined}
    >
      <Ionicons
        name={icon}
        size={20}
        color={next === null ? colors.mutedForeground : colors.foreground}
        style={next === null ? styles.stepperDisabled : undefined}
      />
    </Pressable>
  );

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: spoken }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "increment") step(higher);
        if (event.nativeEvent.actionName === "decrement") step(lower);
      }}
      testID={testID}
    >
      <ListRow
        title={label}
        value={shown}
        trailing={
          <View
            style={[
              styles.stepper,
              {
                backgroundColor: colors.background,
                borderColor: colors.panelBorder,
              },
            ]}
          >
            {button("remove", lower, "decrement")}
            <View
              style={[
                styles.stepperDivider,
                { backgroundColor: colors.panelBorder },
              ]}
            />
            {button("add", higher, "increment")}
          </View>
        }
      />
    </View>
  );
}

type SwitchRowProps = {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testID?: string;
};

/** A settings row with the platform's on/off switch at the trailing edge. */
export function SwitchRow({
  label,
  description,
  value,
  onChange,
  testID,
}: SwitchRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessible
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value }}
      style={({ pressed }) => [
        styles.switchRow,
        pressed && { backgroundColor: colors.muted },
      ]}
      testID={testID}
    >
      <View style={styles.switchTexts}>
        <Text style={[styles.switchLabel, { color: colors.foreground }]}>
          {label}
        </Text>
        {description ? (
          <Text
            style={[
              styles.switchDescription,
              { color: colors.mutedForeground },
            ]}
          >
            {description}
          </Text>
        ) : null}
      </View>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch
          accessible={false}
          value={value}
          onValueChange={onChange}
          // The brand blue (`ring`) in both schemes rather than `primary` or
          // `linkPrimary`: the OS draws the thumb white, which vanishes on
          // the dark `primary` (a warm white) and all but does on the dark
          // link's soft blue.
          trackColor={{ true: colors.ring, false: colors.muted }}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  description: {
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  wheel: {
    alignItems: "center",
  },
  stepper: {
    flexDirection: "row",
    alignItems: "stretch",
    borderWidth: 1,
    borderRadius: touchTarget.actionSize / 2,
    overflow: "hidden",
  },
  stepperButton: {
    minWidth: touchTarget.actionSize + 4,
    minHeight: touchTarget.actionSize,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperDivider: {
    width: 1,
    marginVertical: 10,
  },
  stepperDisabled: {
    opacity: 0.4,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    minHeight: 52,
    gap: spacing.md,
  },
  switchTexts: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: fontWeight.medium,
  },
  switchDescription: {
    fontSize: 13,
    lineHeight: 19,
  },
});
