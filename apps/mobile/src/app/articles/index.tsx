import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ListRow,
  ListSection,
  LoadMoreRow,
  Screen,
  SkeletonListSection,
} from "../../components";
import { ArticleRow } from "../../features/articles/ArticleRow";
import { fetchArticlePage } from "../../features/articles/articles-api";
import { useNumberedPages } from "../../lib/use-numbered-pages";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { spacing } from "../../theme";

/** Placeholder rows while the first page loads: about a screenful. */
const LIST_SKELETON_ROWS = 6;

/**
 * Articles (記事, the web's `/articles`): the articles the operator wrote,
 * pinned first then newest, a page of the server's at a time with a row at
 * the end that reads the next. Open to everyone, signed in or not.
 *
 * @description
 * These are read from the server, and are not the learn contents
 * (`app/learn/`), which ship inside the app and belong to the dojo's ranks.
 *
 * Articles written by members are not listed here, as on the web: they are
 * reached from their author's profile, and shown only to signed-in members.
 * An article with no version in the app's language is listed in English,
 * or else in the language it was written in.
 */
export default function ArticleList() {
  const { t, i18n } = useTranslation();
  const { list, loadingMore, loadMore, reload } = useNumberedPages(
    fetchArticlePage,
    i18n.language,
  );
  const pullToRefresh = usePullToRefresh(reload);

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pullToRefresh} />}
      >
        {list === null ? (
          <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />
        ) : (
          <ListSection>
            {list === "failed" ? (
              <ListRow title={t("articles.loadFailed")} />
            ) : list.items.length === 0 ? (
              <ListRow title={t("articles.empty")} />
            ) : (
              [
                ...list.items.map((article) => (
                  <ArticleRow key={article.slug} article={article} />
                )),
                list.page < list.totalPages ? (
                  <LoadMoreRow
                    key="more"
                    more={loadingMore ? "loading" : "idle"}
                    onPress={() => void loadMore()}
                    testID="articles-more"
                  />
                ) : null,
              ]
            )}
          </ListSection>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
  },
});
