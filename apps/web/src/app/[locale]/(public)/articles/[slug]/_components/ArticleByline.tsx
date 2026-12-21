import { getTranslations } from 'next-intl/server';

import type { AuthorProfile } from '@/lib/users/author-profile';
import { resolveAuthorName } from '@/lib/users/display-name';

import { CardAuthorAvatar } from '@/app/[locale]/_components/CardAuthorAvatar';

type Props = {
  /**
   * The member who wrote the article, as `getArticleByline` returns it:
   * `null` when the article has no author left to show (the account was
   * deleted, or its profile is hidden). The byline then reads as the
   * anonymous user, without a profile link.
   */
  author: AuthorProfile | null;
  locale: string;
};

/**
 * The "Written by" line above a member article's body (会員記事の執筆者).
 *
 * A Server Component rendered on the ISR article page, so it shows the author
 * only — never anything about the viewer.
 *
 * The byline carries the avatar and name. The flair, country and supporter
 * badge chips that `CardAuthorAvatar` can also draw are passed as `null`:
 * `getArticleByline` selects only the three identity fields, and widening it
 * for the chips would add columns to a query shared with other callers.
 */
export async function ArticleByline({ author, locale }: Props) {
  const [t, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: 'articles' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);
  const displayName = resolveAuthorName(author, { fallback: tCommon('anonymousUser') });

  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span>{t('writtenBy')}</span>
      <CardAuthorAvatar
        author={
          author && {
            ...author,
            country: null,
            flair: null,
            supporterBadgeShape: null,
            supporterBadgeColor: null,
          }
        }
        displayName={displayName}
        locale={locale}
      />
    </div>
  );
}
