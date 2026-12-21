/** Where the member edits an article; the new-article page moves here after the first save. */
export function memberArticleEditPath(id: string): string {
  return `/mypage/articles/${id}/edit`;
}

/** The public page of a published member article, under the locale it was written in. */
export function memberArticlePublicPath(locale: string, slug: string): string {
  return `/${locale}/articles/${slug}`;
}

/** The member's upload route for the images of one of their articles. */
export function memberArticleImageEndpoint(articleId: string): string {
  return `/api/articles/${articleId}/images`;
}
