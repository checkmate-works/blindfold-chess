import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReportedTargetRow } from '@/lib/moderation/reports/queue';

import { getModerationOverview } from './moderation-overview';

const mocks = vi.hoisted(() => ({
  countOpenReportedTargets: vi.fn(),
  listReportedTargets: vi.fn(),
  countFlaggedContent: vi.fn(),
  getAvatarCheckStatus: vi.fn(),
  getPostTextCheckStatus: vi.fn(),
  avatarCheckConfiguration: vi.fn(),
  postTextCheckConfiguration: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/moderation/reports/queue', () => ({
  countOpenReportedTargets: mocks.countOpenReportedTargets,
  listReportedTargets: mocks.listReportedTargets,
}));
vi.mock('@/lib/moderation/flagged-content/queries', () => ({
  countFlaggedContent: mocks.countFlaggedContent,
}));
vi.mock('../content-checks/_lib/queries', () => ({
  getAvatarCheckStatus: mocks.getAvatarCheckStatus,
  getPostTextCheckStatus: mocks.getPostTextCheckStatus,
}));
vi.mock('../content-checks/_lib/configuration', () => ({
  avatarCheckConfiguration: mocks.avatarCheckConfiguration,
  postTextCheckConfiguration: mocks.postTextCheckConfiguration,
}));

const NOW = new Date('2030-01-02T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

function reportRow(targetId: string, firstReportedAt: Date): ReportedTargetRow {
  return {
    targetType: 'topic_post',
    targetId,
    targetAuthorId: null,
    targetAuthorUsername: null,
    reportCount: 1,
    reasonCounts: { spam: 1 },
    firstReportedAt,
    lastReportedAt: firstReportedAt,
    lastResolvedAt: null,
    latestSnapshot: { title: null, body: 'text' } as ReportedTargetRow['latestSnapshot'],
  };
}

beforeEach(() => {
  mocks.countOpenReportedTargets.mockResolvedValue(0);
  mocks.listReportedTargets.mockResolvedValue({ rows: [], totalCount: 0 });
  mocks.countFlaggedContent.mockResolvedValue({
    avatar: 0,
    bio: 0,
    post: 0,
    game: 0,
    game_comment: 0,
    chunk: 0,
    chunk_edit_request: 0,
    problem: 0,
    problem_revision: 0,
    position_edit_request: 0,
    article: 0,
  });
  mocks.getAvatarCheckStatus.mockResolvedValue({ oldestWaitingSince: null });
  mocks.getPostTextCheckStatus.mockResolvedValue({ oldestQueuedSince: null });
  mocks.avatarCheckConfiguration.mockReturnValue({ status: 'configured' });
  mocks.postTextCheckConfiguration.mockReturnValue({ status: 'configured' });
});

describe('getModerationOverview: decisions', () => {
  it('lists reports first, then every kind of flagged content, each linked to its queue', async () => {
    const { decisions } = await getModerationOverview(NOW);

    expect(decisions.map(({ label, href }) => [label, href])).toEqual([
      ['Open reports', '/admin/reports'],
      ['Flagged avatars', '/admin/flagged-content?kind=avatar'],
      ['Flagged bios', '/admin/flagged-content?kind=bio'],
      ['Flagged posts', '/admin/flagged-content?kind=post'],
      ['Flagged games', '/admin/flagged-content?kind=game'],
      ['Flagged game comments', '/admin/flagged-content?kind=game_comment'],
      ['Flagged chunks', '/admin/flagged-content?kind=chunk'],
      ['Flagged chunk edit requests', '/admin/flagged-content?kind=chunk_edit_request'],
      ['Flagged problems', '/admin/flagged-content?kind=problem'],
      ['Flagged problem edits', '/admin/flagged-content?kind=problem_revision'],
      ['Flagged problem edit requests', '/admin/flagged-content?kind=position_edit_request'],
      ['Flagged member articles', '/admin/flagged-content?kind=article'],
    ]);
  });

  it('keeps queues with nothing in them, as neutral', async () => {
    const { decisions } = await getModerationOverview(NOW);

    expect(decisions).toHaveLength(12);
    for (const decision of decisions) {
      expect(decision).toMatchObject({ count: 0, variant: 'neutral', oldest: null });
    }
  });

  it('marks a queue with anything in it as danger, with its own count', async () => {
    mocks.countOpenReportedTargets.mockResolvedValue(1);
    mocks.countFlaggedContent.mockResolvedValue({
      avatar: 1,
      bio: 0,
      post: 12,
      game: 0,
      game_comment: 3,
      chunk: 0,
      chunk_edit_request: 2,
      problem: 0,
      problem_revision: 4,
      position_edit_request: 5,
      article: 1,
    });

    const { decisions } = await getModerationOverview(NOW);

    expect(decisions.map(({ count, variant }) => [count, variant])).toEqual([
      [1, 'danger'],
      [1, 'danger'],
      [0, 'neutral'],
      [12, 'danger'],
      [0, 'neutral'],
      [3, 'danger'],
      [0, 'neutral'],
      [2, 'danger'],
      [0, 'neutral'],
      [4, 'danger'],
      [5, 'danger'],
      [1, 'danger'],
    ]);
  });
});

describe('getModerationOverview: reports', () => {
  it('shows the five oldest open reports and puts the first one’s wait on the reports row', async () => {
    mocks.countOpenReportedTargets.mockResolvedValue(7);
    mocks.listReportedTargets.mockResolvedValue({
      rows: [reportRow('oldest', hoursAgo(26)), reportRow('newer', hoursAgo(3))],
      totalCount: 7,
    });

    const { decisions, oldestReports } = await getModerationOverview(NOW);

    expect(mocks.listReportedTargets).toHaveBeenCalledWith({
      status: 'open',
      page: 1,
      pageSize: 5,
    });
    expect(oldestReports.map(({ targetId, age }) => [targetId, age.label, age.variant])).toEqual([
      ['oldest', '1d 2h', 'danger'],
      ['newer', '3h', 'neutral'],
    ]);
    expect(decisions[0].oldest).toMatchObject({
      label: '1d 2h',
      variant: 'danger',
      since: hoursAgo(26),
    });
  });
});

describe('getModerationOverview: checks', () => {
  it('shows each check’s configuration, and no wait when its queue is empty', async () => {
    mocks.avatarCheckConfiguration.mockReturnValue({ status: 'unconfigured' });
    mocks.postTextCheckConfiguration.mockReturnValue({ status: 'stub' });

    const { checks } = await getModerationOverview(NOW);

    expect(checks).toEqual([
      {
        label: 'Avatar check',
        status: { variant: 'danger', label: 'Not configured' },
        oldest: null,
      },
      {
        label: 'Post text check',
        status: { variant: 'info', label: 'Stub (not production)' },
        oldest: null,
      },
    ]);
  });

  it('judges the same wait by each check’s own thresholds', async () => {
    mocks.getAvatarCheckStatus.mockResolvedValue({ oldestWaitingSince: hoursAgo(2) });
    mocks.getPostTextCheckStatus.mockResolvedValue({ oldestQueuedSince: hoursAgo(2) });

    const { checks } = await getModerationOverview(NOW);

    expect(checks.map(({ oldest }) => oldest)).toEqual([
      { label: '2h 0m', variant: 'neutral', since: hoursAgo(2) },
      { label: '2h 0m', variant: 'danger', since: hoursAgo(2) },
    ]);
  });
});
