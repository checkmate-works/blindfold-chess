import { ScrollView, StyleSheet, Text } from "react-native";
import { Stack, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  adjacentLearnArticles,
  learnContents,
} from "@blindfold-chess/features/practice-articles";

import {
  BottomBar,
  Button,
  ListIcon,
  ListRow,
  ListSection,
  Screen,
} from "../../components";
import { GUIDE_RANKS } from "../../features/guides/content";
import { ArticlePracticesSection } from "../../features/learn/ArticlePracticesSection";
import { MarkdownView } from "../../features/learn/MarkdownView";
import { LEARN_ARTICLES } from "../../features/learn/generated/articles";
import { localized } from "../../features/learn/types";
import { useTheme, fontSize, fontWeight, spacing } from "../../theme";

/** One learn article (the web's `/learn/<category>/<slug>`). */
export default function LearnArticleScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const article = LEARN_ARTICLES.find((a) => a.slug === slug);

  if (!article) {
    return <Screen edges={["bottom"]}>{null}</Screen>;
  }

  const neighbours = adjacentLearnArticles(
    learnContents(GUIDE_RANKS, LEARN_ARTICLES),
    article.slug,
  );
  const title = localized(article.title, i18n.language);
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title }} />
      <ScrollView key={article.slug} contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: colors.foreground }]}>
          {title}
        </Text>
        <MarkdownView source={localized(article.body, i18n.language)} />
        <ArticlePracticesSection slug={article.slug} />
        {(neighbours.previous || neighbours.next) && (
          <ListSection style={styles.neighbours}>
            {(["previous", "next"] as const).map((direction) => {
              const neighbour = neighbours[direction];
              return neighbour ? (
                <ListRow
                  key={direction}
                  testID={`learn-${direction}`}
                  title={localized(neighbour.title, i18n.language)}
                  subtitle={t(`learn.${direction}Article`)}
                  leading={
                    <ListIcon
                      ionicon={
                        direction === "previous"
                          ? "arrow-back"
                          : "arrow-forward"
                      }
                    />
                  }
                  onPress={() =>
                    router.replace(`/learn/${neighbour.slug}` as Href)
                  }
                />
              ) : null;
            })}
          </ListSection>
        )}
      </ScrollView>
      <BottomBar>
        <Button
          title={t("learn.toContents")}
          icon="list-outline"
          size="lg"
          testID="learn-to-contents"
          // The contents are a root-stack screen, opened from the dojo. When
          // they are under this article, this pops back to them; when they
          // are not (an article reached from a guide's link or a practice's
          // setup), `dismissTo` opens them instead, so the way to the
          // contents is there however the article was reached.
          onPress={() => router.dismissTo("/learn")}
        />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  neighbours: {
    marginTop: spacing.xl,
  },
  title: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.md,
  },
});
