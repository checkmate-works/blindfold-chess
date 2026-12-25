import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { hasUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../../../components";
import { MemberArticleRow } from "../../../features/articles/ArticleRow";
import { ArticleSignUpOffer } from "../../../features/articles/ArticleSignUpOffer";
import { useMemberArticles } from "../../../features/articles/use-member-articles";
import { fontSize, spacing, useTheme } from "../../../theme";

/** Placeholder rows while the first page loads: about a screenful. */
const LIST_SKELETON_ROWS = 6;

/**
 * Member's articles (メンバーの記事): every article one member published,
 * newest first, a page of 20 at a time, each opening its page. Pushed on
 * the root stack as `/members/<username>/articles` from "See all" under
 * the newest three on the member's profile.
 *
 * @description
 * Signed-in members with a username only, as everything that shows another
 * member. What the server sends of another member is only an article whose
 * current text passed the text check; on the viewer's own list theirs are
 * all there, the unchecked ones marked "In review". Report and Block are
 * on the article's page, not on its row. After a block of the author
 * there, the list, read again on the way back, is answered "not found" and
 * reads "not available", as for every member the viewer may not be shown.
 */
export default function MemberArticlesScreen() {
  const { username = "" } = useLocalSearchParams<{ username: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = hasUsername(auth);
  const { state, loadingMore, loadMore } = useMemberArticles(
    username,
    isMember,
  );

  if (isMember && state.status === "notFound") {
    return (
      <Screen edges={["bottom"]}>
        <View style={styles.center}>
          <Text
            style={[styles.message, { color: colors.foreground }]}
            testID="member-articles-message"
          >
            {t("memberProfile.notFound")}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        {auth.status === "loading" ? null : !isMember ? (
          <ArticleSignUpOffer />
        ) : state.status === "loading" ? (
          <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />
        ) : (
          <ListSection>
            {state.status !== "loaded" ? (
              <ListRow title={t("articles.loadFailed")} />
            ) : state.articles.length === 0 ? (
              <ListRow title={t("articles.member.empty")} />
            ) : (
              [
                ...state.articles.map((article) => (
                  <MemberArticleRow key={article.slug} article={article} />
                )),
                state.hasMore ? (
                  <ListRow
                    key="more"
                    testID="member-articles-more"
                    title={
                      loadingMore
                        ? t("articles.loading")
                        : t("articles.loadMore")
                    }
                    accessory="none"
                    disabled={loadingMore}
                    onPress={loadMore}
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
    paddingBottom: spacing.xxl,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  message: {
    fontSize: fontSize.md,
    textAlign: "center",
  },
});
