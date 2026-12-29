// @vitest-environment jsdom
/**
 * Where a Quadrants challenge goes when it ends: the result page, once, with
 * the score of the moment it ended. The session's timer and questions are
 * stubbed.
 */
import { StrictMode } from 'react';

import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import QuadrantsChallenge from './QuadrantsChallenge';

const { push, session } = vi.hoisted(() => ({
  push: vi.fn(),
  session: { current: {} as Record<string, unknown> },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@blindfold-chess/features/quadrants/client', () => ({
  useQuadrantsSession: () => session.current,
}));
vi.mock('@/app/[locale]/(public)/practice/(challenge)/_hooks/use-quit-confirm', () => ({
  useQuitConfirm: () => ({ showQuitModal: false }),
}));
vi.mock('@/app/[locale]/(public)/practice/_hooks/use-scroll-to-element', () => ({
  useScrollToElement: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/_components/PracticeResultSkeleton', () => ({
  PracticeResultSkeleton: () => <div>result-skeleton</div>,
}));
vi.mock('../../_components/QuadrantsPlaySkeleton', () => ({
  QuadrantsPlaySkeleton: () => <div>play-skeleton</div>,
}));
vi.mock('./QuadrantsPlaying', () => ({ QuadrantsPlaying: () => <div>playing</div> }));

const RUNNING = {
  currentQuestion: { square: 'e4' },
  totalTime: 12,
  correctCount: 3,
  incorrectCount: 1,
  isFinished: false,
};

const challenge = () => (
  <StrictMode>
    <QuadrantsChallenge locale="en" orientation="white" />
  </StrictMode>
);

/** Lets a navigation put off with a timer happen before it is counted. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));

beforeEach(() => {
  session.current = RUNNING;
});

describe('QuadrantsChallenge', () => {
  it('stays on the page while the challenge is running', async () => {
    render(challenge());
    await settle();

    expect(screen.getByText('playing')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('opens the result page once with the score when the challenge ends', async () => {
    const { rerender } = render(challenge());

    session.current = { ...RUNNING, isFinished: true };
    rerender(challenge());
    await settle();

    expect(screen.getByText('result-skeleton')).toBeInTheDocument();
    expect(push).toHaveBeenCalledTimes(1);
    const url = new URL(push.mock.calls[0][0], 'http://localhost');
    expect(url.pathname).toBe('/en/practice/quadrants/result');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      score: '3',
      total: '4',
      time: '12',
    });
  });

  it('does not open it again when the finished screen renders anew', async () => {
    session.current = { ...RUNNING, isFinished: true };
    const { rerender } = render(challenge());
    await settle();

    session.current = { ...RUNNING, isFinished: true, totalTime: 13 };
    rerender(challenge());
    await settle();

    expect(push).toHaveBeenCalledTimes(1);
  });
});
