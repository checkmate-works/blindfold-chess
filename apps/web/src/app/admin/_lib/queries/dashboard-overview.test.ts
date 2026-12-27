import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDashboardOverview } from './dashboard-overview';

const { rowsByTable, listAllAuthUsers } = vi.hoisted(() => ({
  rowsByTable: new Map<unknown, unknown[]>(),
  listAllAuthUsers: vi.fn(),
}));

// Every query resolves to the rows registered for the table it reads.
vi.mock('@/lib/db', async () => {
  const from = (table: unknown) => {
    const query = Object.assign(Promise.resolve(rowsByTable.get(table) ?? []), {
      innerJoin: () => query,
      where: () => query,
      groupBy: () => query,
      orderBy: () => query,
    });
    return query;
  };
  return {
    ...(await vi.importActual('@/lib/db/schema')),
    db: { select: () => ({ from }), selectDistinct: () => ({ from }) },
  };
});
vi.mock('@/lib/supabase/list-all-auth-users', () => ({ listAllAuthUsers }));

const period = { startDate: '2026-12-04', endDate: '2026-12-06' };
const previous = { startDate: '2026-12-01', endDate: '2026-12-03' };

const account = (id: string, date: string, confirmed = true) => ({
  id,
  created_at: `${date}T12:00:00Z`,
  email_confirmed_at: confirmed ? `${date}T12:05:00Z` : undefined,
  app_metadata: { provider: 'email' },
});

describe('getDashboardOverview signup breakdowns', () => {
  beforeEach(async () => {
    const { profiles, signupPlatforms } = await import('@/lib/db');
    rowsByTable.clear();
    rowsByTable.set(profiles, [{ id: 'web' }, { id: 'unrecorded' }, { id: 'before' }]);
    rowsByTable.set(signupPlatforms, [
      { userId: 'web', platform: 'web' },
      { userId: 'before', platform: 'ios' },
    ]);
    listAllAuthUsers.mockResolvedValue([
      account('web', '2026-12-04'),
      account('unrecorded', '2026-12-05'),
      account('no-username', '2026-12-05'),
      account('unconfirmed', '2026-12-06', false),
      account('before', '2026-12-02'),
      account('unconfirmed-before', '2026-12-02', false),
      account('too-old', '2026-11-01'),
    ]);
  });

  it('puts every new user in one step of the registration', async () => {
    const { breakdowns, metrics } = await getDashboardOverview(period, previous);
    expect(breakdowns.signupProgress).toEqual([
      { bucket: 'completed', total: 2, previousTotal: 1 },
      { bucket: 'noUsername', total: 1, previousTotal: 0 },
      { bucket: 'emailUnconfirmed', total: 1, previousTotal: 1 },
    ]);
    expect(metrics.newUsers).toMatchObject({ total: 4, previousTotal: 2 });
  });

  it('leaves incomplete registrations out of the platform breakdown', async () => {
    const { breakdowns } = await getDashboardOverview(period, previous);
    expect(breakdowns.signupPlatform).toEqual([
      { bucket: 'web', total: 1, previousTotal: 0 },
      { bucket: 'ios', total: 0, previousTotal: 1 },
      { bucket: 'android', total: 0, previousTotal: 0 },
      { bucket: 'none', total: 1, previousTotal: 0 },
    ]);
  });
});

describe('getDashboardOverview likes, posters and supporters', () => {
  beforeEach(() => {
    rowsByTable.clear();
    listAllAuthUsers.mockResolvedValue([]);
  });

  it('counts the same likes by liker, by target and in total', async () => {
    const { likes } = await import('@/lib/db');
    rowsByTable.set(likes, [
      { targetType: 'chunk', fromVisitor: true, date: '2026-12-04', count: 2 },
      { targetType: 'chunk', fromVisitor: false, date: '2026-12-04', count: 3 },
      { targetType: 'topic_post', fromVisitor: false, date: '2026-12-06', count: 1 },
      { targetType: 'topic_post', fromVisitor: true, date: '2026-12-02', count: 4 },
    ]);

    const { breakdowns, metrics } = await getDashboardOverview(period, previous);

    expect(breakdowns.liker).toEqual([
      { bucket: 'visitor', total: 2, previousTotal: 4 },
      { bucket: 'member', total: 4, previousTotal: 0 },
    ]);
    expect(breakdowns.likeTarget).toEqual([
      { bucket: 'chunk', total: 5, previousTotal: 0 },
      { bucket: 'topic_post', total: 1, previousTotal: 4 },
    ]);
    expect(metrics.likes).toMatchObject({ total: 6, previousTotal: 4 });
  });

  it('counts a member who posted to two sources as one active poster', async () => {
    const { chunks, topicPosts } = await import('@/lib/db');
    rowsByTable.set(chunks, [{ date: '2026-12-04', userId: 'a', count: 1 }]);
    rowsByTable.set(topicPosts, [
      { date: '2026-12-05', userId: 'a', count: 1 },
      { date: '2026-12-05', userId: 'b', count: 1 },
      { date: '2026-12-01', userId: 'c', count: 1 },
    ]);

    const { activePosters, breakdowns } = await getDashboardOverview(period, previous);

    expect(activePosters).toEqual({ total: 2, previousTotal: 1 });
    expect(breakdowns.posterSource).toContainEqual({
      bucket: 'topic_posts',
      total: 2,
      previousTotal: 1,
    });
  });

  it('counts first-time supporters by period', async () => {
    const { profiles } = await import('@/lib/db');
    rowsByTable.set(profiles, [
      { date: '2026-12-05', count: 2 },
      { date: '2026-12-01', count: 1 },
    ]);

    const { metrics } = await getDashboardOverview(period, previous);

    expect(metrics.newSupporters).toMatchObject({ total: 2, previousTotal: 1 });
  });

  it('counts challenges started by platform, and the outcomes of the period alone', async () => {
    const { challengeAttempts } = await import('@/lib/db');
    rowsByTable.set(challengeAttempts, [
      { platform: 'web', date: '2026-12-04', started: 4, finished: 2, recorded: 1 },
      { platform: 'web', date: '2026-12-06', started: 1, finished: 1, recorded: 1 },
      { platform: 'ios', date: '2026-12-02', started: 3, finished: 3, recorded: 3 },
    ]);

    const { breakdowns, challengePlatforms, metrics } = await getDashboardOverview(
      period,
      previous
    );

    expect(metrics.challenges).toMatchObject({ total: 5, previousTotal: 3 });
    expect(breakdowns.challengePlatform).toEqual([
      { bucket: 'web', total: 5, previousTotal: 0 },
      { bucket: 'ios', total: 0, previousTotal: 3 },
      { bucket: 'android', total: 0, previousTotal: 0 },
      { bucket: 'app_unknown', total: 0, previousTotal: 0 },
      { bucket: 'untracked', total: 0, previousTotal: 0 },
    ]);
    expect(challengePlatforms.slice(0, 2)).toEqual([
      { platform: 'web', started: 5, finished: 3, recorded: 2 },
      { platform: 'ios', started: 0, finished: 0, recorded: 0 },
    ]);
  });

  it('totals the cookie banner answers by decision, apart for each regime', async () => {
    const { consentAnswerCounts, consentBannerViews } = await import('@/lib/db');
    rowsByTable.set(consentAnswerCounts, [
      { day: '2026-12-04', regime: 'opt_in', decision: 'granted', answers: 5 },
      { day: '2026-12-04', regime: 'opt_in', decision: 'denied', answers: 3 },
      { day: '2026-12-02', regime: 'opt_in', decision: 'denied', answers: 1 },
      { day: '2026-12-04', regime: 'opt_out', decision: 'denied', answers: 2 },
      { day: '2026-12-04', regime: 'opt_out', decision: 'granted', answers: 7 },
    ]);
    rowsByTable.set(consentBannerViews, [
      { day: '2026-12-04', regime: 'opt_in', views: 20 },
      { day: '2026-12-04', regime: 'opt_out', views: 40 },
      { day: '2026-12-02', regime: 'opt_out', views: 4 },
    ]);

    const { breakdowns, metrics } = await getDashboardOverview(period, previous);

    expect(breakdowns.consentDecision).toEqual([
      { bucket: 'granted', total: 5, previousTotal: 0 },
      { bucket: 'denied', total: 3, previousTotal: 1 },
    ]);
    // Acknowledging a notice is not agreeing to a question: the metric and
    // its rate are of the answers where visitors are asked.
    expect(metrics.consentAnswers).toMatchObject({ total: 8, previousTotal: 1 });
    expect(breakdowns.consentNoticeDecision).toEqual([
      { bucket: 'granted', total: 7, previousTotal: 0 },
      { bucket: 'denied', total: 2, previousTotal: 0 },
    ]);
    expect(breakdowns.consentViews).toEqual([
      { bucket: 'opt_in', total: 20, previousTotal: 0 },
      { bucket: 'opt_out', total: 40, previousTotal: 4 },
    ]);
  });
});
