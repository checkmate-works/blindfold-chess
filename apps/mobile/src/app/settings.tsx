import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SUPPORTED_LOCALES } from "@blindfold-chess/types";
import {
  ListSection,
  SelectRow,
  SwitchRow,
  TabScrollView,
} from "../components";
import { ScreenNoticeSnackbar } from "../navigation/ScreenNoticeSnackbar";
import { changeLanguage, type Locale } from "../i18n";
import { AccountSection } from "../features/settings/AccountSection";
import { BoardPreferencesSection } from "../features/settings/BoardPreferencesSection";
import { StreakSection } from "../features/settings/StreakSection";
import { setHapticsEnabled, useHapticsEnabled } from "../lib/haptics";
import {
  APPEARANCE_PREFERENCES,
  setAppearancePreference,
  useAppearancePreference,
  type AppearancePreference,
} from "../theme";

/**
 * The label key per language. The picker lists the languages in the order
 * the shared SUPPORTED_LOCALES declares, which is also the order the web
 * app's language switcher uses, so the two apps show the same list.
 */
const LANGUAGE_LABELS: Record<Locale, string> = {
  en: "settings.languageEnglish",
  es: "settings.languageSpanish",
  "pt-BR": "settings.languagePortuguese",
  ja: "settings.languageJapanese",
};

/**
 * The label keys per appearance choice, listed in `APPEARANCE_PREFERENCES`'
 * order (the web's theme setting's order: system, light, dark).
 */
const APPEARANCE_LABELS: Record<
  AppearancePreference,
  { label: string; description: string }
> = {
  system: {
    label: "settings.appearance.system",
    description: "settings.appearance.systemDescription",
  },
  light: {
    label: "settings.appearance.light",
    description: "settings.appearance.lightDescription",
  },
  dark: {
    label: "settings.appearance.dark",
    description: "settings.appearance.darkDescription",
  },
};

/**
 * Settings: account, language, appearance, vibration and board appearance — only what the player
 * sets. The tutorial replay and the About pages are on the Help & About
 * page beside this one on mypage (`about.tsx`).
 *
 * @description
 * Pushed on the root stack from mypage's rows, not a tab of its own:
 * the tab bar holds five tabs (iOS folds a sixth into a "More" tab), and
 * the fifth slot went to the dojo, which a player visits far more often
 * than settings. The account rows open sign-in and username setup in the
 * account modal over it. The language is one row that opens its list in a
 * sheet, like the board's options, rather than one row per language.
 */
export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const currentLanguage = i18n.language as Locale;
  const hapticsEnabled = useHapticsEnabled();
  const appearance = useAppearancePreference();

  const handleLanguageChange = (language: Locale) => {
    if (language !== currentLanguage) {
      changeLanguage(language);
    }
  };

  return (
    <View style={styles.root}>
      <TabScrollView>
        <AccountSection />
        <ListSection>
          <SelectRow
            label={t("settings.language")}
            options={SUPPORTED_LOCALES}
            value={currentLanguage}
            onChange={handleLanguageChange}
            formatOption={(language) => t(LANGUAGE_LABELS[language])}
            testID="settings-language"
          />
          <SelectRow
            label={t("settings.appearance.title")}
            options={APPEARANCE_PREFERENCES}
            value={appearance}
            onChange={setAppearancePreference}
            formatOption={(option) => t(APPEARANCE_LABELS[option].label)}
            describeOption={(option) =>
              t(APPEARANCE_LABELS[option].description)
            }
            testID="settings-appearance"
            optionTestID="settings-appearance"
          />
          <SwitchRow
            label={t("settings.haptics")}
            value={hapticsEnabled}
            onChange={setHapticsEnabled}
            testID="settings-haptics"
          />
        </ListSection>
        <StreakSection />
        <BoardPreferencesSection />
      </TabScrollView>
      {/* "Account deleted", posted by the delete-account screen as it closes. */}
      <ScreenNoticeSnackbar />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
