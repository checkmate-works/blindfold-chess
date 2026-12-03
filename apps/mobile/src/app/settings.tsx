import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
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
import { setHapticsEnabled, useHapticsEnabled } from "../lib/haptics";

const LANGUAGE_LABELS: Record<Locale, string> = {
  ja: "settings.languageJapanese",
  en: "settings.languageEnglish",
  es: "settings.languageSpanish",
  "pt-BR": "settings.languagePortuguese",
};

/**
 * The order the picker lists the languages in — Japanese first, which is
 * not the order the shared SUPPORTED_LOCALES declares. Taken from the label
 * map's keys so the membership list stays single-sourced: `Record<Locale,
 * string>` makes the compiler demand an entry per locale, so a locale added
 * to the shared list cannot go missing from the picker.
 */
const LANGUAGE_ORDER = Object.keys(LANGUAGE_LABELS) as Locale[];

/**
 * Settings: account, language, vibration and board appearance — only what the player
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
            options={LANGUAGE_ORDER}
            value={currentLanguage}
            onChange={handleLanguageChange}
            formatOption={(language) => t(LANGUAGE_LABELS[language])}
            testID="settings-language"
          />
          <SwitchRow
            label={t("settings.haptics")}
            value={hapticsEnabled}
            onChange={setHapticsEnabled}
            testID="settings-haptics"
          />
        </ListSection>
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
