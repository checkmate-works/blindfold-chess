// @vitest-environment jsdom
/**
 * Where a FEN session goes when it ends: the result page, with the scores in
 * the URL. The board and the per-problem result are stubbed; the session
 * state and the scoring are the real ones.
 */
import { StrictMode } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FenSession } from './FenSession';

vi.mock('@/i18n/use-safe-translations');
vi.mock('@/app/[locale]/_contexts/GamePreferencesContext', () => ({
  useGamePreferences: () => ({
    preferences: { boardTheme: 'classic', showCoordinates: true },
    isLoaded: true,
  }),
}));
vi.mock('@/app/[locale]/(public)/practice/_hooks/use-scroll-to-element', () => ({
  realignToElement: vi.fn(),
  useScrollToElement: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/_components/PracticeResultSkeleton', () => ({
  PracticeResultSkeleton: () => <div>result-skeleton</div>,
}));
vi.mock('./FenRecreate', () => ({
  FenRecreate: ({ onSkip, onSubmit }: { onSkip: () => void; onSubmit: () => void }) => (
    <>
      <button onClick={onSkip}>skip</button>
      <button onClick={onSubmit}>submit</button>
    </>
  ),
}));
vi.mock('./FenProblemResult', () => ({
  FenProblemResult: ({ onViewResults }: { onViewResults: () => void }) => (
    <button onClick={onViewResults}>view results</button>
  ),
}));

const KINGS_ONLY = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';

/** Every address assigned to `window.location.href`, in order. */
const navigations: string[] = [];

beforeEach(() => {
  navigations.length = 0;
  const { origin, pathname, search } = window.location;
  vi.stubGlobal('location', {
    origin,
    pathname,
    search,
    get href() {
      return `${origin}${pathname}${search}`;
    },
    set href(url: string) {
      navigations.push(url);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderSession() {
  // Strict Mode renders twice, so a navigation started by rendering itself
  // shows up here as two.
  return render(
    <StrictMode>
      <FenSession locale="en" problemCount={1} shuffle={false} customFen={KINGS_ONLY} />
    </StrictMode>
  );
}

function openedResult() {
  expect(navigations).toHaveLength(1);
  const url = new URL(navigations[0], 'http://localhost');
  return {
    pathname: url.pathname,
    data: JSON.parse(url.searchParams.get('data') ?? 'null'),
    scoreText: url.searchParams.get('scoreText'),
  };
}

describe('FenSession', () => {
  it('stays on the page while the session is running', () => {
    renderSession();

    expect(navigations).toEqual([]);
  });

  it('opens the result page once, with the scores, when the results are asked for', () => {
    renderSession();

    fireEvent.click(screen.getByText('submit'));
    expect(navigations).toEqual([]);
    fireEvent.click(screen.getByText('view results'));

    const { pathname, data, scoreText } = openedResult();
    expect(pathname).toBe('/en/practice/fen/result');
    expect(data).toMatchObject({ score: 0, total: 100 });
    expect(data.results).toHaveLength(1);
    expect(scoreText).toBe('accuracy: 0.0% (0/2)');
    expect(screen.getByText('result-skeleton')).toBeInTheDocument();
  });

  it('opens the result page once, with a zero score, when the only problem is skipped', () => {
    renderSession();

    fireEvent.click(screen.getByText('skip'));

    const { pathname, data } = openedResult();
    expect(pathname).toBe('/en/practice/fen/result');
    expect(data).toMatchObject({ score: 0, total: 100 });
    expect(screen.getByText('result-skeleton')).toBeInTheDocument();
  });
});
