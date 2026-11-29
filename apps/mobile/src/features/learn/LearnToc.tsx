import Ionicons from "@expo/vector-icons/Ionicons";
import type { RankJourney } from "@blindfold-chess/features/dojo-journey";
import type { RankSlug } from "@blindfold-chess/features/dojo-ranks";
import { useRouter, type Href } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Line } from "react-native-svg";

import { DoneMark } from "../../components";
import { controlSize, useTheme } from "../../theme";
import { BeltDot } from "../dojo/BeltDot";
import { allJourneys, useDojoJourney } from "../dojo/use-dojo-journey";
import { guideContent } from "../guides/content";
import {
  guidePageHref,
  guideReadingProgress,
} from "../guides/reading-progress";
import type { GuideLocaleContent } from "../guides/types";
import type { LearnToc as LearnTocData, LearnTocSection } from "./learn-toc";
import { localized, type LearnArticle } from "./types";

/** `BeltDot`'s box: the dot's column, and the indent of every row's text. */
const DOT_BOX = 32;
const LINE_WIDTH = 2;
/** How far a row's press fill reaches past its text on either side. */
const ROW_BLEED = 8;

/**
 * The learn tab's table of contents: one section per rank, then the
 * columns.
 *
 * @description
 * A rank's section is its heading (the belt's dot, `BeltDot`, and the
 * rank's name), its guide's row, then the articles first met at that rank
 * as light rows of their title alone, both indented by the dot's box so
 * their text lines up with the heading's. A dashed line runs down from
 * under the dot to the bottom of the section's last row, tying the rows to
 * their rank. The sections sit on the page itself rather than in
 * `ListSection` panels: a panel's row separators would cross the line,
 * which is why the earlier list of guides went without one. The columns'
 * section keeps the dot's room empty so its heading's text lines up with
 * the others, and has no line, since it belongs to no rank.
 *
 * Every row is a link at least the compact control height (44pt on iOS,
 * 48dp on Android) and, while pressed, only fills with `muted`; the fill
 * reaches a little past the text on both sides, with rounded corners, but
 * not out to the screen's edge.
 */
export function LearnToc({ toc }: { toc: LearnTocData }) {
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
            <View style={styles.dotSpace} />
            <HeadingText>{t("learn.columns")}</HeadingText>
          </View>
          {toc.columns.map((article) => (
            <ArticleRow key={article.slug} article={article} />
          ))}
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
  section: LearnTocSection;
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
      <View>
        <DashedLine />
        {section.hasGuide && <GuideRow rank={section.rank} reading={reading} />}
        {section.articles.map((article) => (
          <ArticleRow key={article.slug} article={article} />
        ))}
      </View>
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
 * The section's dashed line, filling the height of the rows it sits beside.
 * Drawn with svg because iOS cannot draw a dashed border on one side only.
 */
function DashedLine() {
  const { colors } = useTheme();
  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.line}
    >
      <Svg width={LINE_WIDTH} height="100%">
        <Line
          x1={LINE_WIDTH / 2}
          y1={0}
          x2={LINE_WIDTH / 2}
          y2="100%"
          stroke={colors.panelBorder}
          strokeWidth={LINE_WIDTH}
          strokeDasharray="4 3"
        />
      </Svg>
    </View>
  );
}

function TocRow({
  testID,
  accessibilityLabel,
  onPress,
  children,
}: {
  testID: string;
  accessibilityLabel?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      {children}
    </Pressable>
  );
}

/**
 * The rank's guide (教本): its subject as the title, how far it is read —
 * the done mark once every page is, "n / N" part way, nothing before the
 * first page — and a chevron. The count is `guideReadingProgress`'s, the
 * same the guide screen keeps, and is read out in words ("Read", "2 of 5
 * pages read") rather than as the bare mark or numbers. The rank's name is
 * the heading above, so the row neither shows nor reads it again. A press
 * opens the guide at its first unread page, or at the first page once it
 * is read through.
 */
function GuideRow({
  rank,
  reading: { guides, journeys },
}: {
  rank: RankSlug;
  reading: GuideReading;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const guide = guides.guides[rank];
  if (!guide) return null;

  const progress = guideReadingProgress(journeys, rank, guide.pages.length);
  const title = guides.titles[rank] ?? "";
  const finished = progress.read >= progress.total;
  const value =
    !finished && progress.read > 0
      ? t("dojo.rankProgress", { done: progress.read, total: progress.total })
      : undefined;
  const spoken = finished
    ? t("dojo.guideRead")
    : progress.read > 0
      ? t("learn.guidePagesRead", {
          done: progress.read,
          total: progress.total,
        })
      : undefined;

  return (
    <TocRow
      testID={`guide-${rank}`}
      accessibilityLabel={
        spoken === undefined ? undefined : `${title}, ${spoken}`
      }
      onPress={() =>
        router.push(guidePageHref(rank, progress.firstUnreadPage ?? 1))
      }
    >
      <Text style={[styles.guideTitle, { color: colors.foreground }]}>
        {title}
      </Text>
      {value !== undefined && (
        <Text style={[styles.value, { color: colors.mutedForeground }]}>
          {value}
        </Text>
      )}
      {finished && <DoneMark />}
      <Ionicons
        accessible={false}
        importantForAccessibility="no"
        name="chevron-forward"
        size={18}
        color={colors.mutedForeground}
      />
    </TocRow>
  );
}

/** An article: its title alone, lighter than a guide's row. */
function ArticleRow({ article }: { article: LearnArticle }) {
  const { i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <TocRow
      testID={`learn-${article.slug}`}
      onPress={() => router.push(`/learn/${article.slug}` as Href)}
    >
      <Text style={[styles.articleTitle, { color: colors.foreground }]}>
        {localized(article.title, i18n.language)}
      </Text>
    </TocRow>
  );
}

const styles = StyleSheet.create({
  // TabScrollView already pads the sides and spaces its children; the
  // contents are one child, so they only set the gap between sections.
  toc: {
    gap: 28,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
  },
  dotSpace: {
    width: DOT_BOX,
    height: DOT_BOX,
  },
  headingText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
  },
  // Spans the rows' wrapper, which starts at the heading's bottom edge and
  // ends at the last row's, centred under the dot.
  line: {
    position: "absolute",
    left: (DOT_BOX - LINE_WIDTH) / 2,
    top: 0,
    bottom: 0,
    width: LINE_WIDTH,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: controlSize.sm.minHeight,
    marginLeft: DOT_BOX - ROW_BLEED,
    marginRight: -ROW_BLEED,
    paddingHorizontal: ROW_BLEED,
    paddingVertical: 10,
    borderRadius: 8,
  },
  // flex: 1 and wrapping, so enlarged text grows the row downwards instead
  // of running under the progress on its right.
  guideTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
  },
  value: {
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },
  articleTitle: {
    flex: 1,
    fontSize: 14,
  },
});
