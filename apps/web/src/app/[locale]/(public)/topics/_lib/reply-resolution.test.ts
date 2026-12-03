import { describe, expect, it, vi } from 'vitest';

import { type ReplyResolutionPost, decideReplyTarget, rootPostIdOf } from './reply-resolution';

vi.mock('@/lib/db', () => ({ db: {}, topicPosts: {} }));

const TOPIC = { topicType: 'square', topicKey: 'e4' };

function post(overrides: Partial<ReplyResolutionPost>): ReplyResolutionPost {
  return {
    id: 'post',
    userId: 'post-author',
    rootPostId: null,
    replyPermission: 'everyone',
    ...TOPIC,
    ...overrides,
  };
}

describe('decideReplyTarget', () => {
  it('attaches a direct reply to the top-level post and notifies its author', () => {
    const top = post({ id: 'post' });
    expect(decideReplyTarget('post', 'post', top, top, TOPIC)).toEqual({
      parentId: 'post',
      rootPostId: 'post',
      permissionPost: { userId: 'post-author', replyPermission: 'everyone' },
      notifyUserId: 'post-author',
    });
  });

  it('attaches a reply-to-reply under the target, governed by the root post', () => {
    const target = post({ id: 'reply', userId: 'reply-author', rootPostId: 'post' });
    const root = post({ id: 'post', replyPermission: 'followers' });
    expect(decideReplyTarget('reply', 'post', target, root, TOPIC)).toEqual({
      parentId: 'reply',
      rootPostId: 'post',
      permissionPost: { userId: 'post-author', replyPermission: 'followers' },
      notifyUserId: 'reply-author',
    });
  });

  it('keeps a null author as the notify target (anonymised account)', () => {
    const target = post({ id: 'reply', userId: null, rootPostId: 'post' });
    const result = decideReplyTarget('reply', 'post', target, post({}), TOPIC);
    expect(result).toMatchObject({ notifyUserId: null });
  });

  it.each([
    ['target', undefined, post({})],
    ['root', post({ id: 'reply', rootPostId: 'post' }), undefined],
  ])('reports postNotFound when the %s is missing', (_, target, root) => {
    expect(decideReplyTarget('reply', 'post', target, root, TOPIC)).toEqual({
      error: 'postNotFound',
    });
  });
});

describe('decideReplyTarget, when the posts are not in the topic the reply claims', () => {
  // The wrapper validates only the topic. A caller who may post on square e4
  // must not be able to hang a reply under a post from some other thread — a
  // comment inside a private repertoire, for one — by naming its id.
  const elsewhere = { topicType: 'repertoire', topicKey: 'private-repertoire-id' };

  it('refuses a direct reply to a post from another topic', () => {
    const foreign = post({ id: 'post', ...elsewhere });
    expect(decideReplyTarget('post', 'post', foreign, foreign, TOPIC)).toEqual({
      error: 'postNotFound',
    });
  });

  it('refuses a reply-to-reply whose target is from another topic', () => {
    const target = post({ id: 'reply', rootPostId: 'post', ...elsewhere });
    expect(decideReplyTarget('reply', 'post', target, post({}), TOPIC)).toEqual({
      error: 'postNotFound',
    });
  });

  it('refuses a reply whose root is from another topic', () => {
    const target = post({ id: 'reply', rootPostId: 'post' });
    const root = post({ id: 'post', ...elsewhere });
    expect(decideReplyTarget('reply', 'post', target, root, TOPIC)).toEqual({
      error: 'postNotFound',
    });
  });

  it('refuses a post of the same type under a different key', () => {
    const foreign = post({ id: 'post', topicKey: 'd4' });
    expect(decideReplyTarget('post', 'post', foreign, foreign, TOPIC)).toEqual({
      error: 'postNotFound',
    });
  });
});

describe('rootPostIdOf', () => {
  it('uses the target’s root, falling back to the URL post when it has none', () => {
    expect(rootPostIdOf(post({ rootPostId: 'root' }), 'post')).toBe('root');
    expect(rootPostIdOf(post({ rootPostId: null }), 'post')).toBe('post');
  });
});
