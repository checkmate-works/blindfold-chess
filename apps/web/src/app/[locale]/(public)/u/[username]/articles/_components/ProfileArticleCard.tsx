import { Link } from '@/i18n/routing';

import type { MemberArticleListItem } from '@/lib/articles/member-article-queries';
import { formatLocalDate } from '@/lib/i18n/format-date';

type Props = {
  article: MemberArticleListItem;
  locale: string;
};

/**
 * One published member article in a profile's articles archive: title,
 * excerpt and publication date, the whole card linking to the article.
 *
 * Member articles share the `/articles/[slug]` reading page with editorial
 * ones; only the listings are separate. The card carries no author byline
 * because the profile it sits on already names the author.
 */
export function ProfileArticleCard({ article, locale }: Props) {
  return (
    <article className="rounded-md border border-border bg-card transition-colors hover:bg-muted">
      <Link href={`/articles/${article.slug}`} locale={locale} className="block px-4 py-3">
        <h2 className="font-semibold text-foreground break-words">{article.title}</h2>
        {article.excerpt && (
          <p className="mt-1 text-sm text-muted-foreground break-words line-clamp-3">
            {article.excerpt}
          </p>
        )}
        <time
          dateTime={article.publishedAt.toISOString()}
          className="mt-2 block text-xs text-muted-foreground"
        >
          {formatLocalDate(article.publishedAt, locale)}
        </time>
      </Link>
    </article>
  );
}
