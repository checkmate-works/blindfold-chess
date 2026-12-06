import { StyleSheet, Text, View } from "react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as Linking from "expo-linking";
import {
  reminderTimeOptions,
  type StreakSettings,
} from "@blindfold-chess/features/streak";

import {
  ListRow,
  ListSection,
  SelectRow,
  SkeletonListSection,
  SwitchRow,
} from "../../components";
import { useAuth } from "../../auth/use-auth";
import { fontSize, spacing, useTheme } from "../../theme";
import { disableReminder, enableReminder } from "../streak/reminder";
import { fetchStreakSettings, saveStreakSettings } from "../streak/streak-api";

/** The time offered when the reminder is first turned on. */
const DEFAULT_REMINDER_TIME = "20:00";

const TIME_OPTIONS = reminderTimeOptions();

type Problem = "failed" | "permissionDenied" | "unavailable";

/**
 * The streak (連続練習日数) settings, for a signed-in member: whether the
 * streak is shown, and the daily practice reminder with its time.
 *
 * @design The reminder asks for permission when it is turned on
 *
 * The OS's notification question comes the moment the member turns the
 * reminder on, so it arrives with its reason, never at launch. A refusal
 * leaves the reminder off and says how to allow notifications in the OS
 * settings, since the app cannot ask twice. The switch moves only once the
 * reminder is really on: on the server, with this device registered.
 *
 * The settings are the account's, shared with the web and every device;
 * the reminder is sent to each device that turned it on.
 */
export function StreakSection() {
  const auth = useAuth();
  if (auth.status !== "signedIn") return null;
  return <StreakSettingsList userId={auth.account?.userId} />;
}

function StreakSettingsList({ userId }: { userId: string | undefined }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  // undefined = loading, null = could not be read.
  const [settings, setSettings] = useState<StreakSettings | null | undefined>(
    undefined,
  );
  const [problem, setProblem] = useState<Problem | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void fetchStreakSettings().then((result) => {
      if (!cancelled) setSettings("error" in result ? null : result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const title = t("streak.settings.title");
  if (settings === undefined) {
    return <SkeletonListSection title={title} rows={2} />;
  }
  // Optional settings: when they cannot be read, the rest of the screen
  // stands without them.
  if (settings === null) return null;

  const run = async (
    change: () => Promise<StreakSettings | Problem>,
    optimistic?: StreakSettings,
  ) => {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    const before = settings;
    if (optimistic) setSettings(optimistic);
    const result = await change();
    busy.current = false;
    if (typeof result === "string") {
      setSettings(before);
      setProblem(result);
    } else {
      setSettings(result);
    }
  };

  const changeDisplay = (displayEnabled: boolean) =>
    run(
      async () => {
        const saved = await saveStreakSettings({ displayEnabled });
        return "error" in saved ? "failed" : saved;
      },
      { ...settings, displayEnabled },
    );

  const turnReminderOn = (time: string) =>
    run(async () => {
      if (!userId) return "failed";
      const result = await enableReminder(userId, time);
      return result.ok ? result.settings : result.reason;
    });

  const changeReminder = (on: boolean) =>
    on
      ? turnReminderOn(settings.reminderTime ?? DEFAULT_REMINDER_TIME)
      : run(async () => {
          const result = await disableReminder();
          return result.ok ? result.settings : result.reason;
        });

  return (
    <View>
      <ListSection title={title} footer={t("streak.settings.footer")}>
        <SwitchRow
          label={t("streak.settings.display")}
          description={t("streak.settings.displayHelp")}
          value={settings.displayEnabled}
          onChange={changeDisplay}
          testID="streak-display-switch"
        />
        <SwitchRow
          label={t("streak.settings.reminder")}
          description={t("streak.settings.reminderHelp")}
          value={settings.reminderEnabled}
          onChange={changeReminder}
          testID="streak-reminder-switch"
        />
        {settings.reminderEnabled ? (
          <SelectRow
            label={t("streak.settings.reminderTime")}
            options={TIME_OPTIONS}
            value={settings.reminderTime}
            onChange={turnReminderOn}
            formatOption={(time) => time}
            testID="streak-reminder-time"
          />
        ) : null}
        {problem === "permissionDenied" ? (
          <ListRow
            title={t("streak.settings.openSystemSettings")}
            onPress={() => void Linking.openSettings()}
            testID="streak-open-system-settings"
          />
        ) : null}
      </ListSection>
      {problem ? (
        <View style={styles.notes}>
          <Text
            accessibilityRole="alert"
            style={[styles.note, { color: colors.destructive }]}
          >
            {/* streak.settings.problem.<Problem>: streak.settings.problem.failed,
                streak.settings.problem.permissionDenied,
                streak.settings.problem.unavailable */}
            {t(`streak.settings.problem.${problem}`)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notes: { paddingHorizontal: spacing.xs, paddingTop: spacing.sm },
  note: { fontSize: fontSize.sm, lineHeight: 20 },
});
