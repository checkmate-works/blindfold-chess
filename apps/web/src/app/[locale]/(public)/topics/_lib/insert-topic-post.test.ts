import { beforeEach, describe, expect, it, vi } from 'vitest';

import { notifyAdminsOfAnnouncementComment } from '@/lib/admin-notifications/announcement-comment';
import {
  notifyFollowersOfNewPost,
  notifyTopicAuthorOfNewComment,
} from '@/lib/notifications/notification';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import type { TopicType } from './constants';
import { insertPost, insertReply } from './insert-topic-post';

const tx = vi.hoisted(() => ({
  insert: () => ({ values: () => ({ returning: async () => [{ id: 'new-row' }] }) }),
}));

vi.mock('@/lib/db', () => ({
  db: { transaction: (run: (executor: typeof tx) => Promise<unknown>) => run(tx) },
  topicPosts: {},
}));
vi.mock('@/lib/db/announcement-comments', () => ({ ANNOUNCEMENT_COMMENT_TOPIC: 'announcement' }));
vi.mock('@/lib/admin-notifications/announcement-comment', () => ({
  notifyAdminsOfAnnouncementComment: vi.fn(),
}));
vi.mock('@/lib/cache-expire', () => ({ expireTopicPostCounts: vi.fn() }));
vi.mock('@/lib/legal/terms-acceptance');
vi.mock('@/lib/moderation/block');
vi.mock('@/lib/notifications/notification');
vi.mock('@/lib/security/rate-limit');
vi.mock('./permissions', () => ({ enforceReplyPermission: async () => null }));
vi.mock('./reply-resolution', () => ({
  resolveReplyTarget: async () => ({
    parentId: POST_ID,
    rootPostId: POST_ID,
    permissionPost: { userId: 'other' },
    notifyUserId: 'other',
  }),
}));

const POST_ID = '00000000-0000-4000-8000-000000000001';
const authorize = async () => ({ user: { id: 'author' } });

function params(topicType: TopicType) {
  const formData = new FormData();
  formData.set('content', 'hi');
  formData.set('replyPermission', 'everyone');
  return {
    locale: 'en',
    topicIdentifier: 'topic',
    topicType,
    topicKey: 'topic',
    urlSegment: 'topics',
    validateTopic: () => true,
    formData,
  };
}

const post = (topicType: TopicType, topicAuthorId?: string | null) =>
  insertPost(
    {
      ...params(topicType),
      invalidTopicError: 'invalid',
      rateLimit: RATE_LIMITS.createPost,
      validateContent: () => ({ content: 'hi' }),
      emitFeedItem: false,
      topicAuthorId,
    },
    authorize
  );
const reply = (topicType: TopicType) =>
  insertReply({ ...params(topicType), postId: POST_ID }, authorize);

describe('telling the operators about a comment on an announcement', () => {
  beforeEach(() => {
    vi.mocked(notifyAdminsOfAnnouncementComment).mockReset();
  });

  it.each([
    ['comment', post],
    ['reply', reply],
  ])('notifies them of a %s, in the transaction that inserts it', async (_name, write) => {
    expect(await write('announcement')).toMatchObject({ ok: true });

    expect(notifyAdminsOfAnnouncementComment).toHaveBeenCalledExactlyOnceWith(tx, 'author');
  });

  it.each([
    ['comment', post],
    ['reply', reply],
  ])('does not notify them of a %s on another topic', async (_name, write) => {
    expect(await write('chunk')).toMatchObject({ ok: true });

    expect(notifyAdminsOfAnnouncementComment).not.toHaveBeenCalled();
  });
});

describe("telling the commenter's followers", () => {
  beforeEach(() => {
    vi.mocked(notifyFollowersOfNewPost).mockReset();
    vi.mocked(notifyTopicAuthorOfNewComment).mockReset();
  });

  it.each(['position_puzzle', 'position_memory', 'chunk'] as const)(
    'stays silent when the author of a %s comments on it, its creation having been announced',
    async (topicType) => {
      expect(await post(topicType, 'author')).toMatchObject({ ok: true });

      expect(notifyFollowersOfNewPost).not.toHaveBeenCalled();
    }
  );

  it.each(['position_puzzle', 'position_memory', 'chunk'] as const)(
    "tells them, and the content's author, of a comment on someone else's %s",
    async (topicType) => {
      expect(await post(topicType, 'owner')).toMatchObject({ ok: true });

      expect(notifyFollowersOfNewPost).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ actorId: 'author', topicType })
      );
      expect(notifyTopicAuthorOfNewComment).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ authorId: 'owner', actorId: 'author' })
      );
    }
  );

  it.each(['repertoire', 'repertoire_move'] as const)(
    'tells them when the author of a %s comments on it, since creating one announces nothing',
    async (topicType) => {
      expect(await post(topicType, 'author')).toMatchObject({ ok: true });

      expect(notifyFollowersOfNewPost).toHaveBeenCalledOnce();
    }
  );

  it.each(['square', 'opening', 'announcement'] as const)(
    'tells them of a post under a %s, which has no author',
    async (topicType) => {
      expect(await post(topicType)).toMatchObject({ ok: true });

      expect(notifyFollowersOfNewPost).toHaveBeenCalledOnce();
    }
  );

  it('tells them when the author of the content is anonymised', async () => {
    expect(await post('position_puzzle', null)).toMatchObject({ ok: true });

    expect(notifyFollowersOfNewPost).toHaveBeenCalledOnce();
  });
});
