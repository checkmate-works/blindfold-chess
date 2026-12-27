import { describe, expect, it, vi } from 'vitest';

import { getMobileAnnouncement } from './announcements';

/** The rows the next `db.select(...).from(...).where(...)` answers. */
let selected: unknown[] = [];
vi.mock('@/lib/db', () => ({
  db: { select: () => ({ from: () => ({ where: async () => selected }) }) },
  announcements: {},
}));
const getAnnouncementLikeCountsBySlug = vi.fn();
vi.mock('@/lib/db/announcement-likes', () => ({
  getAnnouncementLikeCountsBySlug: (...args: unknown[]) => getAnnouncementLikeCountsBySlug(...args),
}));
vi.mock('@/lib/db/announcements-visibility', () => ({
  publiclyVisibleAnnouncement: () => undefined,
}));

describe('getMobileAnnouncement', () => {
  const variant = (locale: string, title: string) => ({
    id: `id-${locale}`,
    slug: 'notice',
    title,
    content: `# ${title}`,
    locale,
    publishedAt: '2026-11-01T00:00:00.000Z',
  });

  it("answers the reader's locale with the slug's like count across every locale", async () => {
    selected = [variant('en', 'Notice'), variant('ja', 'お知らせ')];
    getAnnouncementLikeCountsBySlug.mockResolvedValue(new Map([['notice', 5]]));

    expect(await getMobileAnnouncement('notice', 'ja')).toEqual({
      slug: 'notice',
      title: 'お知らせ',
      content: '# お知らせ',
      publishedAt: '2026-11-01T00:00:00.000Z',
      likeCount: 5,
    });
    expect(getAnnouncementLikeCountsBySlug).toHaveBeenCalledWith(['notice']);
  });

  it('answers a count of 0 for an announcement nobody has liked', async () => {
    selected = [variant('en', 'Notice')];
    getAnnouncementLikeCountsBySlug.mockResolvedValue(new Map());

    expect((await getMobileAnnouncement('notice', 'en'))?.likeCount).toBe(0);
  });
});
