import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../../components";
import { ArticleRow } from "../../features/articles/ArticleRow";
import {
  fetchArticlePage,
  type ArticlePage,
} from "../../features/articles/articles-api";
import { appendUnlisted } from "../../lib/append-unlisted";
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
  const language = i18n.language;
  const [list, setList] = useState<ArticlePage | "failed" | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadFirst = useCallback(async () => {
    setList(await fetchArticlePage(1, language));
  }, [language]);

  const pullToRefresh = usePullToRefresh(loadFirst);

  useEffect(() => {
    let cancelled = false;
    void fetchArticlePage(1, language).then((page) => {
      if (!cancelled) setList(page);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const loadMore = async (current: ArticlePage) => {
    setLoadingMore(true);
    const next = await fetchArticlePage(current.page + 1, language);
    setLoadingMore(false);
    // A failed page leaves the list as it is; the row stays to try again.
    if (next === "failed") return;
    setList({
      items: appendUnlisted(current.items, next.items, (item) => item.slug),
      page: next.page,
      totalPages: next.totalPages,
    });
  };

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
                  <ListRow
                    key="more"
                    testID="articles-more"
                    title={
                      loadingMore
                        ? t("articles.loading")
                        : t("articles.loadMore")
                    }
                    accessory="none"
                    disabled={loadingMore}
                    onPress={() => void loadMore(list)}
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
