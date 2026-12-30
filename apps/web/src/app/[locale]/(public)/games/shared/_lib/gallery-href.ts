import type { SharedGamesSortMode } from './sort';

/** What the gallery shows: the order, and whether only the viewer's own games. */
export type GalleryView = {
  sort: SharedGamesSortMode;
  mineOnly: boolean;
};

/** Whether `?mine=` asks for the viewer's own games only. */
export function parseMineOnly(raw: string | string[] | undefined): boolean {
  return raw === '1';
}

/**
 * The gallery's address (without the locale) for a view and a page. The
 * defaults (newest first, everyone's games, the first page) are left out, so
 * the plain gallery has one address.
 */
export function galleryHref({ sort, mineOnly }: GalleryView, page = 1): string {
  const query = new URLSearchParams();
  if (sort !== 'new') query.set('sort', sort);
  if (mineOnly) query.set('mine', '1');
  if (page > 1) query.set('page', String(page));
  const search = query.toString();
  return search ? `/games/shared?${search}` : '/games/shared';
}
