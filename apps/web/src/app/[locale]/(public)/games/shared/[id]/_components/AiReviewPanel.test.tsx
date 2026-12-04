import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { AiReview } from '@/lib/ai-review/types';

import { GlossaryTermModalProvider } from '@/app/[locale]/_components/glossary-term/GlossaryTermModalProvider';
import type { Locale } from '@/app/[locale]/_lib/types';

import { AiReviewPanel } from './AiReviewPanel';

/** The principle the fixture review names, as the page would embed it. */
const PRINCIPLE_TERMS = {
  'count-attackers-and-defenders': {
    slug: 'count-attackers-and-defenders',
    name: 'Count attackers and defenders',
    definition: 'Before a capture or a fight for a square, count the attackers and the defenders',
    href: '/en/glossary/count-attackers-and-defenders',
  },
};

function renderPanel(ui: React.ReactElement) {
  return render(
    <GlossaryTermModalProvider terms={PRINCIPLE_TERMS} viewDetailsLabel="View">
      {ui}
    </GlossaryTermModalProvider>
  );
}

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/i18n/routing');

vi.mock('@/app/[locale]/_hooks/use-current-path-as-next', () => ({
  useCurrentPathAsNext: () => '/en/games/shared/x',
}));

const REVIEW: AiReview = {
  locale: 'en',
  content: {
    summary: ['A hard-fought game with one decisive slip.'],
    momentComments: [
      {
        ply: 4,
        explanation: 'This dropped the knight.',
        lesson: 'Count the defenders first.',
        principle: 'count_attackers_and_defenders',
      },
    ],
    strengths: ['Solid opening play.'],
    weaknesses: ['Tactical oversights in the middlegame.'],
    advice: ['Practice counting attackers and defenders.'],
  },
  moments: [
    {
      ply: 4,
      san: 'Nd5',
      moveNumber: 3,
      color: 'white',
      evalBefore: 30,
      evalAfter: -170,
      cpLoss: 200,
      bestMoveSan: 'Qd2',
      judgment: 'mistake',
    },
  ],
  summaryStats: {
    totalPlies: 10,
    playerColor: 'white',
    avgCpLossPlayer: 45,
    judgmentCountsPlayer: { best: 3, good: 1, inaccuracy: 0, mistake: 1, blunder: 0 },
  },
  model: 'gpt-5-mini',
  createdAt: '2026-08-14T00:00:00.000Z',
};

const baseProps = {
  locale: 'en' as Locale,
  review: REVIEW,
  onJumpToPly: vi.fn(),
};

describe('AiReviewPanel', () => {
  it('renders the review when one is cached, with engine facts joined by ply', () => {
    renderPanel(<AiReviewPanel {...baseProps} review={REVIEW} />);

    expect(screen.getByText('A hard-fought game with one decisive slip.')).toBeInTheDocument();
    // The principle is a glossary link in the viewer's language, in the
    // moment's own callout — the review carries no separate tally.
    const links = screen.getAllByRole('link', { name: 'Count attackers and defenders' });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/en/glossary/count-attackers-and-defenders');
    expect(screen.getByText('3. Nd5')).toBeInTheDocument();
    // The grade shows as chess notation, named for assistive tech.
    const grade = screen.getByRole('img', { name: 'aiReview.judgments.mistake' });
    expect(grade).toHaveTextContent('?');
    expect(screen.getByText('+0.3 → -1.7')).toBeInTheDocument();
    expect(screen.getByText('Qd2')).toBeInTheDocument();
    expect(screen.getByText('This dropped the knight.')).toBeInTheDocument();
  });

  it('labels a review written in another language, and only then', () => {
    const { unmount } = renderPanel(<AiReviewPanel {...baseProps} review={REVIEW} />);
    expect(screen.queryByText('aiReview.languageNote')).not.toBeInTheDocument();
    unmount();

    renderPanel(
      <AiReviewPanel
        {...baseProps}

        review={{ ...REVIEW, locale: 'ja' }}
      />
    );
    expect(screen.getByText('aiReview.languageNote')).toBeInTheDocument();
  });

  it('jumps the quick-peek preview when a moment header is clicked', () => {
    const onJumpToPly = vi.fn();
    renderPanel(
      <AiReviewPanel
        {...baseProps}

        review={REVIEW}
        onJumpToPly={onJumpToPly}
      />
    );

    fireEvent.click(screen.getByText('3. Nd5'));
    expect(onJumpToPly).toHaveBeenCalledWith(4);
  });
});

describe('AiReviewPanel — key moment grade filter', () => {
  /** Three grades across four moments, so every filter branch has something. */
  const MULTI_GRADE: AiReview = {
    ...REVIEW,
    content: {
      ...REVIEW.content,
      momentComments: [2, 4, 6, 8].map((ply) => ({
        ply,
        explanation: `explanation-${ply}`,
        lesson: `lesson-${ply}`,
        principle: 'other' as const,
      })),
    },
    moments: (['inaccuracy', 'mistake', 'blunder', 'inaccuracy'] as const).map(
      (judgment, index) => ({
        ...REVIEW.moments[0],
        ply: (index + 1) * 2,
        san: `San${index}`,
        moveNumber: index + 1,
        judgment,
      })
    ),
  };

  const grade = (name: string) => screen.getByRole('button', { name: new RegExp(name) });

  it('offers one toggle per grade present, with its count, all on by default', () => {
    renderPanel(<AiReviewPanel {...baseProps} review={MULTI_GRADE} />);

    const group = screen.getByRole('group');
    expect(
      Array.from(group.querySelectorAll('button')).map((b) => b.textContent?.trim())
      // glyph + (screen-reader-only) grade name + count.
    ).toEqual([
      '?!aiReview.judgments.inaccuracy2',
      '?aiReview.judgments.mistake1',
      '??aiReview.judgments.blunder1',
    ]);
    // No `good` / `best` bucket — the review never selects those as moments.
    expect(screen.getAllByText(/^explanation-/)).toHaveLength(4);
  });

  it('hides the moments of a grade that is toggled off, and brings them back', () => {
    renderPanel(<AiReviewPanel {...baseProps} review={MULTI_GRADE} />);

    fireEvent.click(grade('aiReview.judgments.inaccuracy'));
    expect(grade('aiReview.judgments.inaccuracy')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getAllByText(/^explanation-/).map((el) => el.textContent)).toEqual([
      'explanation-4',
      'explanation-6',
    ]);

    fireEvent.click(grade('aiReview.judgments.inaccuracy'));
    expect(screen.getAllByText(/^explanation-/)).toHaveLength(4);
  });

  it('explains an empty list rather than showing a bare heading', () => {
    renderPanel(<AiReviewPanel {...baseProps} review={MULTI_GRADE} />);

    for (const judgment of ['inaccuracy', 'mistake', 'blunder']) {
      fireEvent.click(grade(`aiReview.judgments.${judgment}`));
    }
    expect(screen.queryByText(/^explanation-/)).toBeNull();
    expect(screen.getByText('aiReview.noMomentsForGrades')).toBeInTheDocument();
  });

  it('omits the filter when every moment shares one grade', () => {
    renderPanel(<AiReviewPanel {...baseProps} review={REVIEW} />);
    expect(screen.queryByRole('group')).toBeNull();
  });
});
