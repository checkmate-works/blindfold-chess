import { buildRankJourney, guideStepKey } from '@blindfold-chess/features/dojo-journey';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RankStageProgress } from './RankStageProgress';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const input = {
  highest: undefined,
  completedSteps: new Set([guideStepKey('mukyu', 1), guideStepKey('mukyu', 2)]),
  attemptedChallenges: new Set<string>(),
  bestScores: [],
  guidePageCounts: { mukyu: 3, '5kyu': 2, '2kyu': 4 },
};

async function renderStages(rank: '5kyu' | '2kyu' | '1dan', highest?: '5kyu') {
  const journey = buildRankJourney(rank, { ...input, highest });
  return render(await RankStageProgress({ locale: 'en', journey }));
}

describe('RankStageProgress', () => {
  it('links each stage to its list: the guides, the practice list narrowed to the rank, the rank page', async () => {
    await renderStages('5kyu');

    expect(screen.getByTestId('stage-learn')).toHaveAttribute('href', '/en/dojo/guides');
    expect(screen.getByTestId('stage-practice')).toHaveAttribute('href', '/en/practice?rank=5kyu');
    expect(screen.getByTestId('stage-exam')).toHaveAttribute('href', '/en/dojo/ranks/5kyu');
  });

  it('counts the pages read across both guides 5kyu reads', async () => {
    await renderStages('5kyu');

    expect(screen.getByTestId('stage-learn')).toHaveTextContent(
      'rankProgress {"done":2,"total":5}'
    );
  });

  it('washes the stage the next step belongs to in the belt tint', async () => {
    await renderStages('5kyu');

    expect(screen.getByTestId('stage-learn').className).toContain('bg-[var(--belt-tint)]');
    expect(screen.getByTestId('stage-exam').className).not.toContain('bg-[var(--belt-tint)]');
  });

  it('reads an exam of one requirement as passed or not, and one of several as a count', async () => {
    await renderStages('1dan');
    expect(screen.getByTestId('stage-exam')).toHaveTextContent('stageExamNotPassed');
    cleanup();

    await renderStages('2kyu');
    expect(screen.getByTestId('stage-exam')).toHaveTextContent('rankProgress {"done":0,"total":2}');
  });

  it('leaves out a stage the rank has nothing for (1dan has no guide and no challenge)', async () => {
    await renderStages('1dan');

    expect(screen.queryByTestId('stage-learn')).toBeNull();
    expect(screen.queryByTestId('stage-practice')).toBeNull();
  });

  it('marks every stage of a held rank done, with no wash', async () => {
    await renderStages('5kyu', '5kyu');

    for (const stage of ['learn', 'practice', 'exam']) {
      const cell = screen.getByTestId(`stage-${stage}`);
      expect(cell.className).not.toContain('bg-[var(--belt-tint)]');
      expect(cell.querySelector('.text-success')).not.toBeNull();
    }
  });
});
