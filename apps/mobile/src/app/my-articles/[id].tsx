import { useLocalSearchParams } from "expo-router";

import { Screen } from "../../components";
import { ArticleEditor } from "../../features/articles/ArticleEditor";

/**
 * Edit Article (記事の編集): the editor on one of the member's own
 * articles, in any status. What it offers for each is in the TSDoc of
 * `ArticleEditor`.
 */
export default function EditArticleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Keyed by the article, so that going from one to another starts clean.
  return (
    <Screen edges={[]}>
      <ArticleEditor key={id} articleId={id ?? ""} />
    </Screen>
  );
}
