import { Screen } from "../../components";
import { ArticleEditor } from "../../features/articles/ArticleEditor";

/**
 * New Article (記事を書く): the editor on an article that does not exist
 * yet. Opened from the member's own list of articles
 * (`app/my-articles/index.tsx`), which offers it only to a member who may
 * write; anyone else who lands here is refused by the first save.
 */
export default function NewArticleScreen() {
  return (
    <Screen edges={[]}>
      <ArticleEditor articleId={null} />
    </Screen>
  );
}
