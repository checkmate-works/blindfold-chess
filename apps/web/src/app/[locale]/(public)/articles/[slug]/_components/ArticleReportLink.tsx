import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { buildReportHref } from '@/lib/moderation/reports/report-href';

type Props = { locale: string; articleId: string; slug: string };

/**
 * The "Report" link under an article (記事の通報リンク): a quiet text link to
 * the report page for this article, which returns to the article afterwards.
 *
 * It is rendered for every viewer and reads no session, cookie or header.
 * The article page is static (ISR) and served the same to everyone, and a
 * per-viewer read in it would turn the route dynamic without any build
 * warning; reads that depend on the user are also rejected on ISR pages by
 * a test. So the link does not hide itself from a signed-out visitor or from
 * the article's author: the report page handles both (it sends a signed-out
 * visitor to sign in and back, and refuses a report on one's own content).
 *
 * Only member articles are reportable: for an editorial article's id the
 * report page answers that the content is unavailable, so render this link
 * on member articles only.
 */
export async function ArticleReportLink({ locale, articleId, slug }: Props) {
  const t = await getTranslations({ locale, namespace: 'report' });
  return (
    <Link
      href={buildReportHref(locale, 'article', articleId, `/${locale}/articles/${slug}`)}
      prefetch={false}
      className="text-sm text-muted-foreground"
    >
      {t('entryLabel')}
    </Link>
  );
}
