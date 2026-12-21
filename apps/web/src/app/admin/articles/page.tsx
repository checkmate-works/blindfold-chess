import { sql } from 'drizzle-orm';

import type { ArticleOrigin } from '@/lib/articles/constants';
import { articles } from '@/lib/db';

import { createAdminSlugGroupListPage } from '../_components/AdminSlugGroupListPage';

const EDITORIAL: ArticleOrigin = 'editorial';

/**
 * Lists the editorial articles only. Members' articles share the `articles`
 * table but are written and edited by their authors, so they are listed, and
 * taken down, on `/admin/member-articles` instead.
 */
export default createAdminSlugGroupListPage({
  table: articles,
  translationNamespace: 'Admin.articlesTable',
  basePath: '/admin/articles',
  newButtonTranslationKey: 'newArticle',
  emptyMessageKey: 'noArticlesFound',
  where: sql`${articles.origin} = ${EDITORIAL}`,
});
