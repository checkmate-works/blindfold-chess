import {
  type JourneyInput,
  buildRankJourney,
  challengeKey,
  guideStepKey,
} from '@blindfold-chess/features/dojo-journey';
import type { EarnedRankSlug } from '@blindfold-chess/features/dojo-ranks';
import { describe, expect, it } from 'vitest';

import { nextStepOf } from './next-step';

const flat = (pages: number) => ({
  format: 'flat',
  pages: Array.from({ length: pages }, () => ({ title: '', paragraphs: [] })),
});
const chapter = (slug: string, pages: number) => ({
  slug,
  title: '',
  description: '',
  pages: flat(pages).pages,
});

const guidesPages = {
  mukyu: flat(3),
  '5kyu': flat(2),
  '4kyu': { format: 'chaptered', chapters: [chapter('king', 2), chapter('knight', 2)] },
};

const t = (key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key;

function stepOf(rank: EarnedRankSlug, input: Partial<JourneyInput> = {}) {
  const journey = buildRankJourney(rank, {
    highest: undefined,
    completedSteps: new Set(),
    attemptedChallenges: new Set(),
    bestScores: [],
    guidePageCounts: { mukyu: 3, '5kyu': 2, '4kyu': 4 },
    ...input,
  });
  return nextStepOf(journey, { locale: 'en', tDojo: t, tRanks: t, guidesPages });
}

const read = (rank: 'mukyu' | '5kyu' | '4kyu', pages: number) =>
  Array.from({ length: pages }, (_, i) => guideStepKey(rank, i + 1));

describe('nextStepOf', () => {
  it('starts a fresh rank with its first guide', () => {
    expect(stepOf('5kyu')).toEqual({
      kind: 'guide',
      label: 'nextStep.guideStart',
      href: '/en/dojo/guides/mukyu',
    });
  });

  it('continues a guide at its first unread page', () => {
    expect(stepOf('5kyu', { completedSteps: new Set(read('mukyu', 1)) })).toEqual({
      kind: 'guide',
      label: 'nextStep.guideContinue',
      href: '/en/dojo/guides/mukyu/2',
    });
  });

  it('opens a chaptered guide at the page of the chapter the count falls in', () => {
    const href = (pages: number) =>
      stepOf('4kyu', { highest: '5kyu', completedSteps: new Set(read('4kyu', pages)) })?.href;
    expect(href(1)).toBe('/en/dojo/guides/4kyu/king/2');
    expect(href(2)).toBe('/en/dojo/guides/4kyu/knight');
    expect(href(3)).toBe('/en/dojo/guides/4kyu/knight/2');
  });

  it('goes on to trying a challenge, then to its bar', () => {
    const completedSteps = new Set([...read('mukyu', 3), ...read('5kyu', 2)]);
    expect(stepOf('5kyu', { completedSteps })).toEqual({
      kind: 'challenge',
      label: 'nextStep.challenge {"challengeName":"challengeNames.square_colors"}',
      href: '/en/practice/square-colors',
    });
    expect(
      stepOf('5kyu', {
        completedSteps,
        attemptedChallenges: new Set([
          challengeKey('square_colors', 'default'),
          challengeKey('coordinate_quiz', 'white'),
        ]),
      })
    ).toMatchObject({ kind: 'score', href: '/en/practice/square-colors' });
  });

  it('opens the exam problem of 2kyu and the game setup of 1dan', () => {
    expect(stepOf('2kyu', { highest: '3kyu' })).toMatchObject({ kind: 'exam' });
    expect(stepOf('1dan', { highest: '1kyu' })).toMatchObject({
      kind: 'game',
      href: '/en/games/new/standard',
    });
  });

  it('has nothing to suggest on a rank already held', () => {
    expect(stepOf('5kyu', { highest: '5kyu' })).toBeUndefined();
  });
});
