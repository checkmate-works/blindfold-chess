import { getTranslations } from 'next-intl/server';

import { getAttachmentsForPosts } from '@/lib/games/get-attachments-for-posts';

import type { Locale } from '@/app/[locale]/_lib/types';

/**
 * Everything a topic page has to resolve on the server before it can hand a
 * page of posts to its (client) post cards, fetched in one round:
 *
 * - `attachments`: each visible post's attachment, keyed by post id. The post
 *   cards are client components and cannot call the server-only
 *   `getAttachmentsForPosts` themselves, so the page pre-resolves the slot.
 *   Posts with no attachment row are absent from the map.
 * - `fallbackVideoTitle`: the title a video attachment renders with when the
 *   provider gave none.
 */
export async function loadPostListRenderData({
  postIds,
  locale,
}: {
  postIds: readonly string[];
  locale: Locale;
}) {
  const [attachments, tVideo] = await Promise.all([
    getAttachmentsForPosts(postIds),
    getTranslations({ locale, namespace: 'postVideoAttachmentRender' }),
  ]);
  return { attachments, fallbackVideoTitle: tVideo('fallbackTitle') };
}
