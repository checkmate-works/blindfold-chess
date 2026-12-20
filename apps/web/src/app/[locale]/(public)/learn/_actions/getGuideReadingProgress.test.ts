import { guideStepKey } from '@blindfold-chess/features/dojo-journey';
import type { JourneyInput } from '@blindfold-chess/features/dojo-journey';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const PAGE_COUNTS = { mukyu: 3, '5kyu': 2, '4kyu': 4 } as const;

const mocks = vi.hoisted(() => ({
  getOptionalUser: vi.fn(),
  getAchievedSlugsForUser: vi.fn(),
  getJourneyInput: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getOptionalUser: mocks.getOptionalUser }));
vi.mock('@/lib/dojo/rank-queries', () => ({
  getAchievedSlugsForUser: mocks.getAchievedSlugsForUser,
}));
vi.mock('@/lib/dojo/journey-input', () => ({
  GUIDE_PAGE_COUNTS: PAGE_COUNTS,
  getJourneyInput: mocks.getJourneyInput,
}));

const { getGuideReadingProgress } = await import('./getGuideReadingProgress');

function input(overrides: Partial<JourneyInput> = {}): JourneyInput {
  return {
    highest: undefined,
    completedSteps: new Set(),
    attemptedChallenges: new Set(),
    bestScores: [],
    guidePageCounts: PAGE_COUNTS,
    ...overrides,
  };
}

describe('getGuideReadingProgress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAchievedSlugsForUser.mockResolvedValue(new Set());
  });

  it('reads nothing for a guest', async () => {
    mocks.getOptionalUser.mockResolvedValue(null);
    expect(await getGuideReadingProgress()).toBeNull();
    expect(mocks.getJourneyInput).not.toHaveBeenCalled();
  });

  it("counts each guide's pages read, including the unranked guide that 5kyu's journey owns", async () => {
    mocks.getOptionalUser.mockResolvedValue({ id: 'user-1' });
    mocks.getJourneyInput.mockResolvedValue(
      input({
        completedSteps: new Set([
          guideStepKey('mukyu', 1),
          guideStepKey('mukyu', 3),
          guideStepKey('5kyu', 1),
          guideStepKey('5kyu', 2),
        ]),
      })
    );

    expect(await getGuideReadingProgress()).toEqual({
      mukyu: { read: 2, total: 3, firstUnreadPage: 2 },
      '5kyu': { read: 2, total: 2 },
      '4kyu': { read: 0, total: 4, firstUnreadPage: 1 },
    });
  });
});
