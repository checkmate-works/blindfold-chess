import { describe, expect, it, vi } from 'vitest';

import {
  type MobileNotificationRow,
  parseNotificationGroups,
  toMobileNotification,
} from './notifications';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', async () => ({ ...(await vi.importActual('@/lib/db/schema')), db: {} }));
vi.mock('@/lib/moderation/block', () => ({ getBlockedUserIds: vi.fn() }));
vi.mock('./announcements', () => ({ getMobileAnnouncementTitles: vi.fn() }));

describe('parseNotificationGroups', () => {
  it.each([
    [null, ['announcement']],
    ['', ['announcement']],
    ['nonsense', ['announcement']],
    ['member', ['member']],
    ['announcement,member', ['announcement', 'member']],
    [' member , announcement ,later', ['announcement', 'member']],
  ])('reads %j as %j', (param, groups) => {
    expect(parseNotificationGroups(param)).toEqual(groups);
  });
});

describe('toMobileNotification', () => {
  const row: MobileNotificationRow = {
    id: 'n-1',
    type: 'follow',
    targetType: 'user',
    metadata: {},
    createdAt: new Date('2026-12-01T00:00:00Z'),
    isRead: false,
    announcementSlug: null,
    announcementTitle: null,
    actorId: 'u-2',
    actorUsername: 'bob',
    actorDisplayName: null,
    actorAvatarUrl: null,
  };
  const titles = new Map([['notice', 'Notice']]);

  it('sends only the fields of its kind', () => {
    expect(toMobileNotification({ ...row, metadata: { secret: 'x' } }, titles)).toEqual({
      id: 'n-1',
      kind: 'follow',
      actor: { userId: 'u-2', username: 'bob', displayName: null, avatarUrl: null },
      createdAt: '2026-12-01T00:00:00.000Z',
      read: false,
    });
  });

  it('titles a comment row with its announcement in the reader locale', () => {
    expect(
      toMobileNotification(
        {
          ...row,
          type: 'reply',
          targetType: 'topic_post',
          metadata: { topicType: 'announcement', topicKey: 'notice', postId: 'p-1' },
        },
        titles
      )
    ).toMatchObject({ kind: 'commentReply', slug: 'notice', title: 'Notice' });
  });

  it('drops a member row without a nameable actor, or of a kind the app cannot open', () => {
    expect(toMobileNotification({ ...row, actorUsername: null }, titles)).toBeUndefined();
    expect(toMobileNotification({ ...row, type: 'puzzle_forked' }, titles)).toBeUndefined();
    expect(
      toMobileNotification(
        { ...row, type: 'like', targetType: 'challenge_rank_update', metadata: {} },
        titles
      )
    ).toBeUndefined();
  });
});
