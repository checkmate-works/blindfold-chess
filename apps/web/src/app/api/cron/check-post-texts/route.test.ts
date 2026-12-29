import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  itRejectsUnauthenticatedCronCalls,
  makeCronRequest,
  restoreCronSecretAfterEach,
} from '../__test-support__/cron-auth';
import { GET } from './route';

vi.mock('@sentry/nextjs');

const mockCheck = vi.fn();
vi.mock('@/lib/content/check-unchecked-post-texts', () => ({
  checkUncheckedPostTexts: () => mockCheck(),
}));

const mockCheckGames = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-texts', () => ({
  checkUncheckedGameTexts: () => mockCheckGames(),
}));

const mockCheckGameComments = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-comment-texts', () => ({
  checkUncheckedGameCommentTexts: () => mockCheckGameComments(),
}));

const mockCheckChunks = vi.fn();
vi.mock('@/lib/content/check-unchecked-chunk-texts', () => ({
  checkUncheckedChunkTexts: () => mockCheckChunks(),
}));

const mockCheckChunkEditRequests = vi.fn();
vi.mock('@/lib/content/check-unchecked-chunk-edit-request-texts', () => ({
  checkUncheckedChunkEditRequestTexts: () => mockCheckChunkEditRequests(),
}));

const mockCheckProblems = vi.fn();
vi.mock('@/lib/content/check-unchecked-problem-texts', () => ({
  checkUncheckedProblemTexts: () => mockCheckProblems(),
}));

const mockCheckProblemRevisions = vi.fn();
vi.mock('@/lib/content/check-unchecked-problem-revision-texts', () => ({
  checkUncheckedProblemRevisionTexts: () => mockCheckProblemRevisions(),
}));

const mockCheckPositionEditRequests = vi.fn();
vi.mock('@/lib/content/check-unchecked-position-edit-request-texts', () => ({
  checkUncheckedPositionEditRequestTexts: () => mockCheckPositionEditRequests(),
}));

const mockCheckArticles = vi.fn();
vi.mock('@/lib/content/check-unchecked-article-texts', () => ({
  checkUncheckedArticleTexts: () => mockCheckArticles(),
}));

const mockCheckBios = vi.fn();
vi.mock('@/lib/users/check-unchecked-bios', () => ({
  checkUncheckedBios: () => mockCheckBios(),
}));

const PATH = '/api/cron/check-post-texts';

/** Auth gate and both post-auth outcomes of the post text check cron. */
describe('GET /api/cron/check-post-texts — auth', () => {
  restoreCronSecretAfterEach();

  beforeEach(() => {
    mockCheck.mockReset();
    mockCheckGames.mockReset();
    mockCheckGameComments.mockReset();
    mockCheckChunks.mockReset();
    mockCheckChunkEditRequests.mockReset();
    mockCheckProblems.mockReset();
    mockCheckProblemRevisions.mockReset();
    mockCheckPositionEditRequests.mockReset();
    mockCheckArticles.mockReset();
    mockCheckBios.mockReset();
  });

  itRejectsUnauthenticatedCronCalls({ path: PATH, handler: GET, job: mockCheck });

  it('runs the checks of posts, games, game comments, chunks, chunk edit requests, problems, problem edit histories, problem edit requests, member articles and bios in that order, and returns every count when bearer matches CRON_SECRET exactly', async () => {
    process.env.CRON_SECRET = 'super-secret';
    const order: string[] = [];
    mockCheck.mockImplementationOnce(async () => {
      order.push('posts');
      return { checked: 3, passed: 2, flagged: 1, failed: 0 };
    });
    mockCheckGames.mockImplementationOnce(async () => {
      order.push('games');
      return { checked: 2, passed: 1, flagged: 0, failed: 1 };
    });
    mockCheckGameComments.mockImplementationOnce(async () => {
      order.push('gameComments');
      return { checked: 4, passed: 3, flagged: 1, failed: 0 };
    });
    mockCheckChunks.mockImplementationOnce(async () => {
      order.push('chunks');
      return { checked: 2, passed: 2, flagged: 0, failed: 0 };
    });
    mockCheckChunkEditRequests.mockImplementationOnce(async () => {
      order.push('chunkEditRequests');
      return { checked: 1, passed: 0, flagged: 1, failed: 0 };
    });
    mockCheckProblems.mockImplementationOnce(async () => {
      order.push('problems');
      return { checked: 6, passed: 5, flagged: 1, failed: 0 };
    });
    mockCheckProblemRevisions.mockImplementationOnce(async () => {
      order.push('problemRevisions');
      return { checked: 7, passed: 6, flagged: 0, failed: 1 };
    });
    mockCheckPositionEditRequests.mockImplementationOnce(async () => {
      order.push('positionEditRequests');
      return { checked: 2, passed: 1, flagged: 1, failed: 0 };
    });
    mockCheckArticles.mockImplementationOnce(async () => {
      order.push('articles');
      return { checked: 5, passed: 4, flagged: 0, failed: 1 };
    });
    mockCheckBios.mockImplementationOnce(async () => {
      order.push('bios');
      return { checked: 1, passed: 1, flagged: 0, failed: 0 };
    });

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      message: 'Post text check completed',
      checked: 3,
      passed: 2,
      flagged: 1,
      failed: 0,
      games: { checked: 2, passed: 1, flagged: 0, failed: 1 },
      gameComments: { checked: 4, passed: 3, flagged: 1, failed: 0 },
      chunks: { checked: 2, passed: 2, flagged: 0, failed: 0 },
      chunkEditRequests: { checked: 1, passed: 0, flagged: 1, failed: 0 },
      problems: { checked: 6, passed: 5, flagged: 1, failed: 0 },
      problemRevisions: { checked: 7, passed: 6, flagged: 0, failed: 1 },
      positionEditRequests: { checked: 2, passed: 1, flagged: 1, failed: 0 },
      articles: { checked: 5, passed: 4, flagged: 0, failed: 1 },
      bios: { checked: 1, passed: 1, flagged: 0, failed: 0 },
    });
    expect(order).toEqual([
      'posts',
      'games',
      'gameComments',
      'chunks',
      'chunkEditRequests',
      'problems',
      'problemRevisions',
      'positionEditRequests',
      'articles',
      'bios',
    ]);
  });

  it('returns 500 when the check throws (post-auth error path)', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockCheck.mockRejectedValueOnce(new Error('boom'));

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});
