import Constants from "expo-constants";
import { useTranslation } from "react-i18next";

import { ListRow, ListSection, TabScrollView } from "../components";
import { TutorialSection } from "../features/about/TutorialSection";
import { openWebPage, openWebPageInApp } from "../lib/web-pages";
import { useTheme } from "../theme";

/** The web pages the info section opens in the in-app browser, in display order. */
const INFO_PAGES = [
  { key: "faq", path: "/faq" },
  { key: "contact", path: "/contact" },
  { key: "terms", path: "/terms" },
  { key: "privacy", path: "/privacy" },
  { key: "licenses", path: "/licenses" },
] as const;

/**
 * Help & About: the tutorial replay, then the FAQ, contact, legal and
 * license pages, with the app version under them.
 *
 * @description
 * Pushed on the root stack from mypage, beside the settings row. None of
 * these rows changes how the app behaves — they are ways to learn the app
 * and read about it — so they sit apart from settings, which keeps only
 * what the player sets.
 */
export default function AboutScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();

  return (
    <TabScrollView>
      <TutorialSection />
      {/* about.info.{faq,contact,terms,privacy,licenses} */}
      <ListSection
        title={t("about.info.title")}
        footer={t("about.info.version", {
          version: Constants.expoConfig?.version ?? "",
        })}
      >
        {INFO_PAGES.map(({ key, path }) => (
          <ListRow
            key={key}
            title={t(`about.info.${key}`)}
            accessory="external"
            onPress={() =>
              path === "/licenses"
                ? openWebPage(path, i18n.language)
                : openWebPageInApp(path, i18n.language, colors.primary)
            }
            testID={`about-${key}`}
          />
        ))}
      </ListSection>
    </TabScrollView>
  );
}
