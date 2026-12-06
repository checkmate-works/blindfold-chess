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

import { useTheme, fontSize, fontWeight, spacing } from "../theme";
import { BottomSheet } from "./BottomSheet";
import { ListRow, ListSection } from "./List";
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
