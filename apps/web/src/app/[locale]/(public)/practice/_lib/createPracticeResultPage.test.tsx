import { isValidElement } from 'react';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser } from '@/lib/auth';
import { getScoreComparison } from '@/lib/db/score-comparison';
import { captureError } from '@/lib/sentry/capture-error';

import { createLeaderboardPracticeResultPage } from './createPracticeResultPage';

vi.mock('next-intl/server', () => ({ getTranslations: vi.fn(), setRequestLocale: vi.fn() }));
vi.mock('@/lib/auth', () => ({ getOptionalUser: vi.fn() }));
vi.mock('@/lib/db/get-exp-info-by-source', () => ({ getExpInfoBySource: vi.fn() }));
vi.mock('@/lib/db/score-comparison', () => ({ getScoreComparison: vi.fn() }));
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));
vi.mock('@/app/[locale]/_lib/metadata', () => ({
  generateCanonicalMetadata: vi.fn(),
  resolveTitle: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/_components/RelatedPracticeSection', () => ({
  RelatedPracticeSection: () => null,
}));
vi.mock('../_components/GuestSignUpBanner', () => ({ GuestSignUpBanner: () => null }));
vi.mock('../_components/PracticeResultLoadingSkeleton', () => ({
  PracticeResultLoadingSkeleton: () => null,
}));
vi.mock('../_components/RecordSection', () => ({ RecordSection: () => null }));
vi.mock('./resolveLeaderboardWithFallback', () => ({
  resolveLeaderboardWithFallback: vi.fn().mockResolvedValue(null),
}));

type Element = { props: Record<string, unknown> };

/** The record card the page hands to its result client. */
async function renderRecordSection(): Promise<unknown> {
  const Page = createLeaderboardPracticeResultPage(() => null, {
    practiceId: 'square-colors',
    module: 'square_colors',
    resolveKey: () => 'default',
  });
  const page = (await Page({
    params: Promise.resolve({ locale: 'en' }),
    searchParams: Promise.resolve({}),
  })) as unknown as Element;
  return (page.props.children as Element).props.recordSection;
}

describe('createLeaderboardPracticeResultPage', () => {
  beforeEach(() => {
    vi.mocked(captureError).mockClear();
    vi.mocked(getOptionalUser).mockResolvedValue({ id: 'user-1' } as never);
  });

  it('reports a failed history read and still shows the record card, empty', async () => {
    const failure = new Error('db down');
    vi.mocked(getScoreComparison).mockRejectedValue(failure);

    const section = await renderRecordSection();

    expect(captureError).toHaveBeenCalledWith(failure, expect.any(String));
    expect(isValidElement(section)).toBe(true);
    expect((section as unknown as Element).props.comparison).toEqual({
      current: undefined,
      previousBest: undefined,
      previousLast: undefined,
    });
  });
});
