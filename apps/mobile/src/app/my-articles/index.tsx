import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  Button,
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../../components";
import { formatArticleDate } from "../../features/articles/articles-api";
import {
  type OwnArticleSummary,
  type OwnArticles,
  fetchOwnArticles,
} from "../../features/articles/own-articles-api";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { fontSize, spacing, useTheme } from "../../theme";

/** Placeholder rows while the list loads. */
const LIST_SKELETON_ROWS = 4;

/**
 * My Articles (自分の記事, the web's `/mypage/articles`): every article the
 * member wrote, drafts and ones a moderator took down included, most
 * recently changed first, and the way to a new one.
 *
 * @description
 * Opened from My Page. Each row says where the article stands: a draft,
 * published, published and still waiting for the text check ("In review",
 * during which other members' apps do not show it), or taken down. A row
 * opens the editor.
 *
 * Who may write is the web's allow-list, which the server answers with the
 * list (`canWrite`). A member who may not write gets no "New article"
 * button and a line saying so, and still sees what they wrote, since they
 * can take it down or delete it.
 *
 * The list is read again each time the screen comes back into focus, as
 * the editor it opens changes it.
 */
export default function MyArticles() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const [list, setList] = useState<OwnArticles | "failed" | null>(null);

  const load = useCallback(async () => {
    const answer = await fetchOwnArticles();
    setList("error" in answer ? "failed" : answer);
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const pullToRefresh = usePullToRefresh(load);

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pullToRefresh} />}
      >
        {list !== null && list !== "failed" && list.canWrite && (
          <Button
            title={t("articles.write.new")}
            onPress={() => router.push("/my-articles/new")}
            size="lg"
            fullWidth
            testID="my-articles-new"
          />
        )}
        {list !== null && list !== "failed" && !list.canWrite && (
          <Text
            style={[styles.note, { color: colors.mutedForeground }]}
            testID="my-articles-not-available"
          >
            {t("articles.write.errors.notAvailable")}
          </Text>
        )}
        {list === null ? (
          <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />
        ) : (
          <ListSection>
            {list === "failed" ? (
              <ListRow title={t("articles.loadFailed")} />
            ) : list.articles.length === 0 ? (
              <ListRow title={t("articles.write.empty")} />
            ) : (
              list.articles.map((article) => (
                <OwnArticleRow key={article.id} article={article} />
              ))
            )}
          </ListSection>
        )}
      </ScrollView>
    </Screen>
  );
}

function OwnArticleRow({ article }: { article: OwnArticleSummary }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const status =
    article.status === "published" && !article.checked
      ? "inReview"
      : article.status;
  return (
    <ListRow
      testID={`my-article-${article.id}`}
      title={article.title}
      subtitle={formatArticleDate(article.updatedAt, i18n.language)}
      // articles.write.status.{draft,published,inReview,removed}
      value={t(`articles.write.status.${status}`)}
      onPress={() =>
        router.push({
          pathname: "/my-articles/[id]",
          params: { id: article.id },
        })
      }
    />
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
