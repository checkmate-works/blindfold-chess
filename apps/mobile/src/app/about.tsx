import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListRow, ListSection, TabScrollView } from "../components";
import { TutorialSection } from "../features/about/TutorialSection";
import { openWebPageInApp } from "../lib/web-pages";
import { useTheme } from "../theme";

/** The web pages the info section opens in the in-app browser, in display order. */
const INFO_PAGES = [
  { key: "contact", path: "/contact" },
  { key: "terms", path: "/terms" },
  { key: "privacy", path: "/privacy" },
] as const;

/**
 * Help & About: the tutorial replay, then the contact and legal pages
 * and the app's own open-source licenses, with the app version under them.
 *
 * @description
 * Pushed on the root stack from mypage, beside the settings row. None of
 * these rows changes how the app behaves — they are ways to learn the app
 * and read about it — so they sit apart from settings, which keeps only
 * what the player sets. The web pages open in the in-app browser, so the
 * player never leaves the app; the licenses are a native screen, since the
 * web's page lists what the web bundles rather than what the app ships.
 *
 * The web's FAQ is deliberately not linked here. Each answer the app needs
 * is given where its question comes up instead — how Exp is earned beside
 * the Exp and the level bar (`ExpHelpSheet`), which engine the AI is under
 * the AI-game setup's "?", why `Nd2` was refused once it has been refused
 * more than once (`AmbiguousMoveHint`) — so the player reads it at the
 * moment it applies rather than on a page of questions.
 */
export default function AboutScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <TabScrollView>
      <TutorialSection />
      {/* about.info.{contact,terms,privacy} */}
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
              openWebPageInApp(path, i18n.language, colors.linkPrimary)
            }
            testID={`about-${key}`}
          />
        ))}
        <ListRow
          title={t("about.info.licenses")}
          onPress={() => router.push("/licenses")}
          testID="about-licenses"
        />
      </ListSection>
    </TabScrollView>
  );
}
