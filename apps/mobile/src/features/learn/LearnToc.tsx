import type { RankJourney } from "@blindfold-chess/features/dojo-journey";
import type { RankSlug } from "@blindfold-chess/features/dojo-ranks";
import type {
  LearnContents,
  LearnContentsSection,
} from "@blindfold-chess/features/practice-articles";
import { useRouter, type Href } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { DoneMark, ListIcon, ListRow, ListSection } from "../../components";
import { useTheme } from "../../theme";
import { BeltDot } from "../dojo/BeltDot";
import { allJourneys, useDojoJourney } from "../dojo/use-dojo-journey";
import { guideContent } from "../guides/content";
import {
  guidePageHref,
  guideReadingProgress,
} from "../guides/reading-progress";
import type { GuideLocaleContent } from "../guides/types";
import { localized, type LearnArticle } from "./types";

/** Grouped contents retain the rank hierarchy while giving every entry a full tap row. */
export function LearnToc({ toc }: { toc: LearnContents<LearnArticle> }) {
  const { t, i18n } = useTranslation();
  // Read once here rather than per guide row: the hook syncs the dojo
  // record each time its screen is focused.
  const { journeyOf } = useDojoJourney();
  const reading: GuideReading = {
    guides: guideContent(i18n.language),
    journeys: allJourneys(journeyOf),
  };
  return (
    <View style={styles.toc}>
      {toc.sections.map((section) => (
        <RankSection key={section.rank} section={section} reading={reading} />
      ))}
      {toc.columns.length > 0 && (
        <View>
          <View style={styles.heading}>
            <HeadingText>{t("learn.columns")}</HeadingText>
          </View>
          <ListSection>
            {toc.columns.map((article) => (
              <ArticleRow key={article.slug} article={article} />
            ))}
          </ListSection>
        </View>
      )}
    </View>
  );
}

/** What a guide row needs to show how far its guide is read. */
type GuideReading = {
  guides: GuideLocaleContent;
  journeys: readonly RankJourney[];
};

function RankSection({
  section,
  reading,
}: {
  section: LearnContentsSection<LearnArticle>;
  reading: GuideReading;
}) {
  const { t } = useTranslation();
  return (
    <View>
      <View style={styles.heading}>
        <BeltDot slug={section.rank} />
        {/* ranks.names.mukyu, ranks.names.5kyu, ranks.names.4kyu, … */}
        <HeadingText>{t(`ranks.names.${section.rank}`)}</HeadingText>
      </View>
      <ListSection>
        {section.hasGuide && <GuideRow rank={section.rank} reading={reading} />}
        {section.articles.map((article) => (
          <ArticleRow key={article.slug} article={article} />
        ))}
      </ListSection>
    </View>
  );
}

function HeadingText({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[styles.headingText, { color: colors.foreground }]}
    >
      {children}
    </Text>
  );
}

/**
 * The rank's guide (教本): its subject as the title, how far it is read —
 * a page count, or a done mark once every page is — and a chevron.
 * The count is `guideReadingProgress`'s, the
 * same the guide screen keeps, and is read out in words ("Read", "2 of 5
 * pages read") rather than as the bare mark or numbers. The rank's name is
 * the heading above, so the row neither shows nor reads it again. A press
 * opens the guide at its first unread page, or at the first page once it
 * is read through. Its tile is `ListIcon`'s blue tone, the articles'
 * purple: the guide stands first in its rank without the solid primary
 * tile, which read as a button.
 */
function GuideRow({
  rank,
  reading: { guides, journeys },
}: {
  rank: RankSlug;
  reading: GuideReading;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const guide = guides.guides[rank];
  if (!guide) return null;

  const progress = guideReadingProgress(journeys, rank, guide.pages.length);
  const title = guides.titles[rank] ?? "";
  const finished = progress.read >= progress.total;
  const spoken = finished
    ? t("dojo.guideRead")
    : t("learn.guidePagesRead", {
        done: progress.read,
        total: progress.total,
      });

  return (
    <ListRow
      testID={`guide-${rank}`}
      title={title}
      subtitle={`${t("learn.guide")} · ${spoken}`}
      leading={<ListIcon ionicon="book-outline" tone="blue" />}
      trailing={finished ? <DoneMark /> : undefined}
      accessibilityLabel={`${title}, ${t("learn.guide")}, ${spoken}`}
      onPress={() =>
        router.push(guidePageHref(rank, progress.firstUnreadPage ?? 1))
      }
    />
  );
}

/** Related topics stay in their rank's group, with the same navigation affordance. */
function ArticleRow({ article }: { article: LearnArticle }) {
  const { i18n } = useTranslation();
  const router = useRouter();
  return (
    <ListRow
      testID={`learn-${article.slug}`}
      title={localized(article.title, i18n.language)}
      leading={<ListIcon ionicon="document-text-outline" tone="purple" />}
      onPress={() => router.push(`/learn/${article.slug}` as Href)}
    />
  );
}

const styles = StyleSheet.create({
  toc: {
    gap: 24,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 32,
    marginBottom: 8,
  },
  headingText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
  },
});
