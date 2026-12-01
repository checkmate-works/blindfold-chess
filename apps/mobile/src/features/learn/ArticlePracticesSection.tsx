import { StyleSheet } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";

import { practicesForArticle } from "@blindfold-chess/features/practice-articles";

import { ListIcon, ListRow, ListSection } from "../../components";
import {
  MOBILE_PRACTICE_MODULES,
  practiceModuleRoute,
} from "../../navigation/practice-modules";
import { spacing } from "../../theme";

/**
 * The practices that put an article to use, one row each into the
 * practice's setup: the way back from reading to doing, the reverse of
 * the setup screen's article rows (`PracticeArticlesSection`), and drawn
 * from the same table. Nothing is drawn for an article no practice links.
 */
export function ArticlePracticesSection({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const modules = practicesForArticle(slug).flatMap((menuType) =>
    MOBILE_PRACTICE_MODULES.filter(
      (module) => module.slug === menuType.replaceAll("_", "-"),
    ),
  );
  if (modules.length === 0) return null;

  return (
    <ListSection title={t("learn.practiceThis")} style={styles.section}>
      {modules.map((module) => (
        <ListRow
          key={module.slug}
          testID={`learn-practice-${module.slug}`}
          title={t(`practice.${module.i18nKey}.title`)}
          leading={<ListIcon ionicon={module.icon} />}
          onPress={() =>
            router.push(`/practice/${practiceModuleRoute(module)}` as Href)
          }
        />
      ))}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: spacing.xl,
  },
});
