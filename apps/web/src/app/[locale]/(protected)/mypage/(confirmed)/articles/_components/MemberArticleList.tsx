'use client';

import NextLink from 'next/link';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { memberArticleEditPath } from '../_lib/paths';
import type { MemberArticleStatus } from '../_lib/status';
import { MemberArticleDeleteButton } from './MemberArticleDeleteButton';

/**
 * A row of the list as the page hands it over: plain strings only, the update
 * date already formatted on the server (so the client does not re-render it
 * against its own clock and disagree with the server's HTML), and the public
 * link resolved only for a published article.
 */
export type MemberArticleListItem = {
  id: string;
  title: string;
  status: MemberArticleStatus;
  /** ISO timestamp for `<time dateTime>`. */
  updatedAt: string;
  updatedAtLabel: string;
  /** `/{locale}/articles/{slug}` when published, otherwise null. */
  viewHref: string | null;
};

type Props = {
  articles: MemberArticleListItem[];
  locale: string;
};

const STATUS_LABEL_KEY: Record<MemberArticleStatus, string> = {
  draft: 'statusDraft',
  published: 'statusPublished',
  removed: 'statusRemoved',
};

const STATUS_BADGE_CLASSES: Record<MemberArticleStatus, string> = {
  draft: 'border-border bg-secondary text-foreground',
  published: 'border-primary/30 bg-primary/10 text-primary',
  removed: 'border-destructive/30 bg-destructive/10 text-destructive',
};

/**
 * The member's own articles, most recently updated first, with what each
 * status allows: a removed article (taken down by an admin) can no longer be
 * edited, only deleted; only a published one has a public page to view.
 */
export function MemberArticleList({ articles, locale }: Props) {
  const t = useTranslations('memberArticles');

  if (articles.length === 0) {
    return <p className="py-8 text-center text-muted-foreground">{t('empty')}</p>;
  }

  return (
    <ul className="space-y-3">
      {articles.map((article) => (
        <li
          key={article.id}
          className="flex flex-col gap-2 rounded-md border border-border p-3"
          data-testid="member-article-row"
          data-article-id={article.id}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span
              className={`inline-block rounded-md border px-2 py-0.5 font-medium ${STATUS_BADGE_CLASSES[article.status]}`}
            >
              {t(STATUS_LABEL_KEY[article.status])}
            </span>
            <time dateTime={article.updatedAt}>{article.updatedAtLabel}</time>
          </div>
          <p className="truncate font-medium text-foreground">{article.title}</p>
          <div className="flex flex-wrap gap-2">
            {article.status !== 'removed' && (
              <Link href={memberArticleEditPath(article.id)} locale={locale}>
                <Button asChild variant="primary" size="sm">
                  {t('edit')}
                </Button>
              </Link>
            )}
            {article.viewHref && (
              // The article's own locale, which may differ from the page's,
              // is already in the path, so the locale-prefixing Link is not used.
              <NextLink href={article.viewHref}>
                <Button asChild variant="outline" size="sm">
                  {t('view')}
                </Button>
              </NextLink>
            )}
            <MemberArticleDeleteButton articleId={article.id} title={article.title} />
          </div>
        </li>
      ))}
    </ul>
  );
}
