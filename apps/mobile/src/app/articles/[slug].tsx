import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { hasUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { Screen } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MoreButton } from "../../components/MoreButton";
import { ArticleBody } from "../../features/articles/ArticleBody";
import { ArticleSignUpOffer } from "../../features/articles/ArticleSignUpOffer";
import {
  formatArticleDate,
  type Article,
  type MemberArticle,
} from "../../features/articles/articles-api";
import {
  loadArticle,
  type ArticleScreenState,
  type ArticleViewer,
} from "../../features/articles/load-article";
import { MarkdownBlocks } from "../../features/learn/MarkdownView";
import { MemberLink } from "../../features/members/MemberLink";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../features/moderation";
import { memberName } from "../../lib/member-name";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";

/**
 * Article (記事詳細, the web's `/articles/<slug>`): one article, the
 * operator's or a member's. Pushed on the root stack from the articles
 * list, a member's profile, and any link to `/articles/…` in an article's
 * or an announcement's body.
 *
 * @description
 * One screen for both kinds because the web gives both one address, so a
 * link does not say which it leads to; `loadArticle` finds out.
 *
 * - **The operator's article** is open to everyone, signed in or not: its
 *   images show, its links can be tapped (one to `/articles/…` opens this
 *   screen again), and an embedded video or post is a line that opens it on
 *   its own site. When it has no version in the app's language, a note
 *   above the body says so.
 * - **A member's article** is sent only to a signed-in member with a
 *   username, and only once the text check has passed its current text;
 *   anyone else gets the offer to sign up in its place. Its body is text
 *   and structure only: an image or an embed is replaced by a line saying
 *   it is not shown in the app (nothing checks an uploaded image), and a
 *   link is its words, which cannot be tapped (nothing checks where a
 *   member's link leads). The title is plain text.
 *
 *   The author line opens the author's profile, and the "⋯" beside it
 *   opens Report and Block (`PlayerActionsSheet`): the report names the
 *   article, so the moderators get its text, and Block names its author.
 *   A report or a block takes the article off the screen at once, in
 *   place; a block's Undo brings it back. The viewer's own article has no
 *   author line and no "⋯", and says "In review" until the check has
 *   passed it, which is when other members see it.
 *
 * No like, no comments (the web has neither on an article) and no way to
 * write or edit one: that stays on the web. The whole body is the article,
 * so it waits behind a centred spinner; the header shows the title the
 * list passed meanwhile.
 */
export default function ArticleScreen() {
  const { slug = "", title } = useLocalSearchParams<{
    slug: string;
    title?: string;
  }>();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const viewer: ArticleViewer =
    auth.status === "loading"
      ? "unknown"
      : hasUsername(auth)
        ? "member"
        : "guest";
  const language = i18n.language;
  const key = `${slug}\n${language}\n${viewer}`;
  const [answer, setAnswer] = useState<{
    key: string;
    state: ArticleScreenState;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadArticle(slug, language, viewer).then((state) => {
      if (!cancelled) setAnswer({ key, state });
    });
    return () => {
      cancelled = true;
    };
  }, [key, slug, language, viewer]);
  // An answer for another slug, language or viewer is not this screen's.
  const state: ArticleScreenState =
    answer?.key === key ? answer.state : { status: "loading" };

  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const [hidden, setHidden] = useState<"blocked" | "reported" | null>(null);

  const loadedTitle =
    state.status === "editorial" || state.status === "member"
      ? state.article.title
      : undefined;
  const message =
    state.status === "notFound"
      ? t("articles.notFound")
      : state.status === "failed"
        ? t("articles.loadFailed")
        : state.status === "member" && hidden === "blocked"
          ? t("articles.member.hiddenBlocked")
          : state.status === "member" && hidden === "reported"
            ? t("articles.member.hiddenReported")
            : null;

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          title:
            hidden === null
              ? (loadedTitle ?? title ?? t("articles.title"))
              : t("articles.title"),
        }}
      />
      {message !== null ? (
        <View style={styles.center}>
          <Text
            style={[styles.message, { color: colors.foreground }]}
            testID="article-message"
          >
            {message}
          </Text>
        </View>
      ) : state.status === "loading" ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : state.status === "signUp" ? (
        <ScrollView contentContainerStyle={styles.content}>
          <ArticleSignUpOffer />
        </ScrollView>
      ) : state.status === "editorial" ? (
        <EditorialArticle article={state.article} language={language} />
      ) : state.status === "member" ? (
        <MemberArticleBody article={state.article} onActions={setActionsFor} />
      ) : null}
      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={() => setHidden("blocked")}
        onUnblocked={() => setHidden(null)}
        onReported={() => setHidden("reported")}
      />
      <ModerationSnackbar />
    </Screen>
  );
}

function EditorialArticle({
  article,
  language,
}: {
  article: Article;
  language: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.content} testID="article-body">
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.foreground }]}
      >
        {article.title}
      </Text>
      <Text style={[styles.date, { color: colors.mutedForeground }]}>
        {formatArticleDate(article.publishedAt, language)}
      </Text>
      {article.locale !== language ? (
        <Text
          style={[
            styles.note,
            { color: colors.mutedForeground, backgroundColor: colors.muted },
          ]}
          testID="article-not-translated"
        >
          {t("articles.notTranslated")}
        </Text>
      ) : null}
      <ArticleBody body={article.body} />
    </ScrollView>
  );
}

function MemberArticleBody({
  article,
  onActions,
}: {
  article: MemberArticle;
  onActions: (player: ModeratedPlayer) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const author = article.author;
  const authorName = author ? memberName(author) : "";
  const date = formatArticleDate(article.publishedAt, i18n.language);

  return (
    <ScrollView contentContainerStyle={styles.content} testID="article-body">
      {/* Plain text on purpose: no Markdown, no link detection. */}
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.foreground }]}
      >
        {article.title}
      </Text>
      {author ? (
        <View style={styles.authorLine}>
          <MemberLink
            username={author.username}
            name={authorName}
            accessibilityLabel={`${authorName}, ${date}`}
            style={styles.author}
            testID="article-author"
          >
            {/* Keyed by the URL so that a new picture gets another try
                after an earlier one failed to load. */}
            <MemberAvatar
              key={author.avatarUrl ?? ""}
              url={author.avatarUrl ?? null}
              size={AVATAR_SIZE}
            />
            <View style={styles.authorText}>
              <Text
                style={[styles.name, { color: colors.foreground }]}
                numberOfLines={2}
              >
                {authorName}
              </Text>
              <Text
                style={[styles.authorDate, { color: colors.mutedForeground }]}
              >
                {date}
              </Text>
            </View>
          </MemberLink>
          <MoreButton
            onPress={() =>
              onActions({
                userId: author.userId,
                name: authorName,
                reportTarget: { targetType: "article", targetId: article.id },
              })
            }
            accessibilityLabel={t("leaderboard.actionsFor", {
              name: authorName,
            })}
            testID="article-actions"
          />
        </View>
      ) : (
        <Text style={[styles.date, { color: colors.mutedForeground }]}>
          {date}
        </Text>
      )}
      {article.self && !article.checked ? (
        <Text
          style={[
            styles.note,
            { color: colors.mutedForeground, backgroundColor: colors.muted },
          ]}
          testID="article-in-review"
        >
          {t("articles.member.inReviewNote")}
        </Text>
      ) : null}
      <MarkdownBlocks blocks={article.blocks} />
    </ScrollView>
  );
}

const AVATAR_SIZE = 36;

const styles = StyleSheet.create({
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
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  title: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
  },
  date: {
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    overflow: "hidden",
  },
  /**
   * Reaches into the content's right padding, so that the "⋯", whose glyph
   * sits in the middle of a wider touch target, ends near the edge.
   */
  authorLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    marginRight: spacing.xs - spacing.lg,
  },
  author: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.md,
  },
  authorText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  authorDate: {
    fontSize: fontSize.sm,
  },
});
