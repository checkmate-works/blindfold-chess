import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { formatLocalDate } from "../../lib/format-local-date";
import { ListRow } from "../../components";
import { type ArticleSummary, type MemberArticleSummary } from "./articles-api";

/**
 * One editorial article in a `ListSection`: the title, the date under it,
 * and "Pinned" at the trailing edge of a pinned one. Opens the article.
 */
export function ArticleRow({ article }: { article: ArticleSummary }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  return (
    <ListRow
      testID={`article-${article.slug}`}
      title={article.title}
      subtitle={formatLocalDate(article.publishedAt, i18n.language)}
      value={article.pinned ? t("articles.pinned") : undefined}
      onPress={() =>
        router.push({
          pathname: "/articles/[slug]",
          params: { slug: article.slug, title: article.title },
        })
      }
    />
  );
}

/**
 * One member article in its author's list: the title and the date, and "In
 * review" on the viewer's own article the text check has not passed yet,
 * which only they see. The title is plain text, as everything a member
 * wrote is drawn. No author and no "⋯": the list is one member's, shown
 * under their profile, and the report is on the article's page.
 */
export function MemberArticleRow({
  article,
}: {
  article: MemberArticleSummary;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  return (
    <ListRow
      testID={`member-article-${article.slug}`}
      title={article.title}
      subtitle={formatLocalDate(article.publishedAt, i18n.language)}
      value={
        article.self && !article.checked ? t("articles.inReview") : undefined
      }
      onPress={() =>
        router.push({
          pathname: "/articles/[slug]",
          params: { slug: article.slug, title: article.title },
        })
      }
    />
  );
}
