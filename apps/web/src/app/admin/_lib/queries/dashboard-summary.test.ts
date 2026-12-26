import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDashboardSummary } from './dashboard-summary';

const { rowsByTable, listAllAuthUsers, getActiveMemberIds } = vi.hoisted(() => ({
  rowsByTable: new Map<unknown, unknown[]>(),
  listAllAuthUsers: vi.fn(),
  getActiveMemberIds: vi.fn(),
}));

// Every query resolves to the rows registered for the table it reads.
vi.mock('@/lib/db', async () => {
  const from = (table: unknown) => {
    const query = Object.assign(Promise.resolve(rowsByTable.get(table) ?? []), {
      innerJoin: () => query,
      where: () => query,
      groupBy: () => query,
    });
    return query;
  };
  return {
    ...(await vi.importActual('@/lib/db/schema')),
    db: { select: () => ({ from }), selectDistinct: () => ({ from }) },
  };
});
vi.mock('@/lib/supabase/list-all-auth-users', () => ({ listAllAuthUsers }));
vi.mock('./active-members', () => ({ getActiveMemberIds }));

const recent = { startDate: '2026-11-29', endDate: '2026-12-26' };

const account = (id: string, provider: string, confirmed = true) => ({
  id,
  created_at: '2025-01-01T12:00:00Z',
  email_confirmed_at: confirmed ? '2025-01-01T12:05:00Z' : undefined,
  app_metadata: { provider },
});

describe('getDashboardSummary', () => {
  beforeEach(() => {
    rowsByTable.clear();
    listAllAuthUsers.mockResolvedValue([]);
    getActiveMemberIds.mockResolvedValue(new Set());
  });

  it('puts every account in one step of the registration and one method', async () => {
    const { profiles, signupPlatforms } = await import('@/lib/db');
    rowsByTable.set(profiles, [{ id: 'a' }, { id: 'b' }]);
    rowsByTable.set(signupPlatforms, [{ userId: 'a', platform: 'ios' }]);
    listAllAuthUsers.mockResolvedValue([
      account('a', 'apple'),
      account('b', 'email'),
      account('c', 'email', false),
    ]);

    const { users } = await getDashboardSummary(recent);

    expect(users.total).toBe(3);
    expect(users.byProgress).toEqual([
      { bucket: 'completed', count: 2 },
      { bucket: 'noUsername', count: 0 },
      { bucket: 'emailUnconfirmed', count: 1 },
    ]);
    expect(users.byMethod).toContainEqual({ bucket: 'email', count: 2 });
    // The unconfirmed account is in no platform row, not in "not recorded".
    expect(users.byPlatform).toEqual([
      { bucket: 'web', count: 0 },
      { bucket: 'ios', count: 1 },
      { bucket: 'android', count: 0 },
      { bucket: 'none', count: 1 },
    ]);
  });

  it('counts the same likes by liker, by target and in total', async () => {
    const { likes } = await import('@/lib/db');
    rowsByTable.set(likes, [
      { targetType: 'chunk', fromVisitor: true, count: 2 },
      { targetType: 'chunk', fromVisitor: false, count: 3 },
      { targetType: 'topic_post', fromVisitor: false, count: 1 },
    ]);

    const { activeMembers } = await getDashboardSummary(recent);

    expect(activeMembers.likes).toEqual({
      total: 6,
      byLiker: [
        { bucket: 'visitor', count: 2 },
        { bucket: 'member', count: 4 },
      ],
      byTarget: [
        { bucket: 'chunk', count: 5 },
        { bucket: 'topic_post', count: 1 },
      ],
    });
  });

  it('counts a member who posted to two sources once, and active members over the range', async () => {
    const { chunks, topicPosts } = await import('@/lib/db');
    rowsByTable.set(chunks, [{ userId: 'a', total: 1 }]);
    rowsByTable.set(topicPosts, [
      { userId: 'a', total: 2 },
      { userId: 'b', total: 2 },
    ]);
    getActiveMemberIds.mockResolvedValue(new Set(['a', 'b', 'c']));

    const { activeMembers } = await getDashboardSummary(recent);

    expect(activeMembers.ugcPosts).toMatchObject({ total: 3, posters: 2 });
    expect(activeMembers.recentlyActive).toBe(3);
    expect(getActiveMemberIds).toHaveBeenCalledWith({ period: recent, region: 'all' });
  });

  it('dates the consent count from its first answer where visitors are asked', async () => {
    const { consentAnswerCounts } = await import('@/lib/db');
    rowsByTable.set(consentAnswerCounts, [
      {
        regime: 'opt_in',
        decision: 'granted',
        answers: 5,
        answersSinceViews: 0,
        since: '2026-12-27',
      },
      {
        regime: 'opt_in',
        decision: 'denied',
        answers: 3,
        answersSinceViews: 0,
        since: '2026-12-26',
      },
      {
        regime: 'opt_out',
        decision: 'denied',
        answers: 9,
        answersSinceViews: 0,
        since: '2026-12-20',
      },
    ]);

    const { consent } = await getDashboardSummary(recent);

    expect(consent.byDecision).toEqual([
      { bucket: 'granted', count: 5 },
      { bucket: 'denied', count: 3 },
    ]);
    expect(consent.since).toBe('2026-12-26');
    expect(consent.viewsSince).toBeNull();
  });

  it('sets the banner views of each regime beside the answers given since views are counted', async () => {
    const { consentAnswerCounts, consentBannerViews } = await import('@/lib/db');
    rowsByTable.set(consentAnswerCounts, [
      {
        regime: 'opt_in',
        decision: 'granted',
        answers: 50,
        answersSinceViews: 6,
        since: '2026-12-25',
      },
      {
        regime: 'opt_in',
        decision: 'denied',
        answers: 20,
        answersSinceViews: 2,
        since: '2026-12-25',
      },
      {
        regime: 'opt_out',
        decision: 'denied',
        answers: 3,
        answersSinceViews: 3,
        since: '2026-12-28',
      },
    ]);
    rowsByTable.set(consentBannerViews, [
      { regime: 'opt_in', views: 20, since: '2026-12-29' },
      { regime: 'opt_out', views: 90, since: '2026-12-28' },
    ]);

    const { consent } = await getDashboardSummary(recent);

    expect(consent.reach).toEqual({
      opt_in: { views: 20, granted: 6, denied: 2 },
      opt_out: { views: 90, granted: 0, denied: 3 },
    });
    expect(consent.viewsSince).toBe('2026-12-28');
  });

  it('says that no answer has been counted rather than a date', async () => {
    const { consent } = await getDashboardSummary(recent);
    expect(consent.since).toBeNull();
    expect(consent.reach.opt_in).toEqual({ views: 0, granted: 0, denied: 0 });
  });
});
