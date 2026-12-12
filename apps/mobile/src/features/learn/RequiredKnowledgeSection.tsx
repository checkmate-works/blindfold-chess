import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { ChessPieceIcon } from "@blindfold-chess/icons";
import { practiceArticles } from "@blindfold-chess/features/practice-articles";
import type { PracticeMenuType } from "@blindfold-chess/features/practice-registry";

import { ListIcon, ListRow, ListSection } from "../../components";
import { useOpenRootScreen } from "../../navigation/use-open-root-screen";
import { ARTICLE_PIECES } from "./article-pieces";
import { LEARN_ARTICLES } from "./generated/articles";
import { LEARN_CATEGORY_ICONS, localized } from "./types";

const PIECE_SIZE = 22;

type ArticleSectionProps = {
  /** The learn articles to list (`LEARN_ARTICLES` slugs), in order. */
  slugs: readonly string[];
};

/**
 * The web practice page's article cards, as grouped rows under `title` that
 * open each article in the app's learn screen. The rows read the articles'
 * own titles and excerpts, the way the learn tab lists them, so a practice
 * needs no strings of its own for them, and a row draws the article's piece
 * from `ARTICLE_PIECES` where it has one. Its tile is `ListIcon`'s purple
 * tone, as the learn tab draws an article. An article the app does not ship
 * is left out, and with none left the section is not drawn.
 *
 * A free-play result shows the same rows inside the session modal, so a row
 * opens its article through `useOpenRootScreen`: from a result it closes
 * the session first, and the article opens over the setup.
 */
function ArticleSection({
  title,
  slugs,
}: ArticleSectionProps & { title: string }) {
  const { i18n } = useTranslation();
  const openRootScreen = useOpenRootScreen();
  const articles = slugs.flatMap((slug) => {
    const article = LEARN_ARTICLES.find((a) => a.slug === slug);
    return article ? [article] : [];
  });
  if (articles.length === 0) return null;

  return (
    <ListSection title={title}>
      {articles.map((article) => {
        const piece = ARTICLE_PIECES[article.slug];
        return (
          <ListRow
            key={article.slug}
            leading={
              <ListIcon
                ionicon={LEARN_CATEGORY_ICONS[article.category]}
                tone="purple"
              >
                {piece && (
                  <ChessPieceIcon type={piece} color="w" size={PIECE_SIZE} />
                )}
              </ListIcon>
            }
            title={localized(article.title, i18n.language)}
            subtitle={localized(article.excerpt, i18n.language)}
            onPress={() => openRootScreen(`/learn/${article.slug}` as Href)}
            testID={`required-knowledge-${article.slug}`}
          />
        );
      })}
    </ListSection>
  );
}

type PracticeArticlesSectionProps = {
  /** The practice whose articles to list, from the shared table. */
  menuType: PracticeMenuType;
  /**
   * The setting that narrows the list to its subject, where the practice
   * has one (legal moves' and route planner's selected piece). A value the
   * table does not narrow, or none, lists every article of the practice.
   */
  variant?: string;
  /** Whether the rows sit on the practice's setup or under its result. */
  placement: "setup" | "result";
};

/**
 * A practice's learn articles, as the shared practice-to-articles table
 * lists them, under the heading the web uses for that place. Nothing is
 * drawn for a practice with no articles.
 *
 * The heading follows the table's `kind` on the setup only: a
 * `prerequisite` list is "Required Knowledge" (what the practice assumes
 * the player already knows), a `related` one "Related Articles" (further
 * reading). A result is always "Related Articles", whatever the kind: the
 * web's result pages say "Related Learning" there, and the app has the one
 * string for both, so algebraic notation and FEN read "Required Knowledge"
 * on their setup and "Related Articles" on their result.
 *
 * The heading is always one of those two names and never a free-text
 * title, so a screen cannot drift to a third.
 */
export function PracticeArticlesSection({
  menuType,
  variant,
  placement,
}: PracticeArticlesSectionProps) {
  const { t } = useTranslation();
  const entry = practiceArticles(menuType, variant);
  if (!entry) return null;
  const title =
    placement === "setup" && entry.kind === "prerequisite"
      ? t("practice.requiredKnowledge")
      : t("practice.relatedArticles");
  return <ArticleSection title={title} slugs={entry.slugs} />;
}

/**
 * Articles listed by slug, under the "Related Articles" heading, for a
 * screen that is not a single practice's (a dojo rank lists every article
 * its practices read). A practice's own setup or result uses
 * `PracticeArticlesSection`, which reads its list and heading from the
 * shared table.
 */
export function RelatedArticlesSection(props: ArticleSectionProps) {
  const { t } = useTranslation();
  return <ArticleSection title={t("practice.relatedArticles")} {...props} />;
}
