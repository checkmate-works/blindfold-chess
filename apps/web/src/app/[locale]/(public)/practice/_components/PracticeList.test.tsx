import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getPracticeListProgress } from '@/app/[locale]/(public)/practice/_actions/getPracticeListProgress';

import type { DojoEntryContent } from './DojoEntry';
import { PracticeList, type PracticeListItem } from './PracticeList';
import { PracticeRankBadge } from './PracticeRankBadge';

const mockReplace = vi.fn();
let query = '';
let mockAuth: { user: { id: string } | null; isLoading: boolean };

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => '/en/practice',
  useSearchParams: () => new URLSearchParams(query),
}));

vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('@/app/[locale]/(public)/practice/_actions/getPracticeListProgress', () => ({
  getPracticeListProgress: vi.fn(),
}));

const items: PracticeListItem[] = [
  { key: 'coordinate-quiz', rank: '5kyu', challenge: true, card: <p>Coordinate Quiz</p> },
  { key: 'board-symmetry', rank: null, challenge: true, card: <p>Board Symmetry</p> },
  {
    key: 'route-planner',
    rank: '3kyu',
    challenge: true,
    card: (
      <div>
        <p>Route Planner</p>
        <PracticeRankBadge slug="3kyu" label="3rd Kyū" locale="en" pressLabel="About 3rd Kyū" />
      </div>
    ),
  },
  { key: 'puzzle', rank: '2kyu', challenge: false, card: <p>Puzzle</p> },
];

const dojo: DojoEntryContent = {
  href: '/en/dojo',
  title: 'Dojo',
  goals: {
    '5kyu': 'Next goal: 5th Kyū',
    '4kyu': 'Next goal: 4th Kyū',
    '3kyu': 'Next goal: 3rd Kyū',
    '2kyu': 'Next goal: 2nd Kyū',
    '1kyu': 'Next goal: 1st Kyū',
    '1dan': 'Next goal: 1st Dan',
  },
  allAchieved: '1st Dan · Every rank earned',
  stages: { learn: 'Learn', practice: 'Practice', exam: 'Exam' },
  count: '{done} / {total}',
  examPassed: 'Passed',
  examNotPassed: 'Not yet',
  guestStage: { stage: 'learn', done: 0, total: 5 },
};

function list() {
  return (
    <PracticeList
      dojo={dojo}
      items={items}
      ranks={[
        { slug: '5kyu', label: '5th Kyū' },
        { slug: '3kyu', label: '3rd Kyū' },
        { slug: '2kyu', label: '2nd Kyū' },
      ]}
      allLabel="All"
      filterLabel="Filter by rank"
      listHeading="Practice Modules"
      challengeHeading="Challenges"
      freePlayHeading="Free play"
      rankSheet={{
        cards: { '3kyu': <p>What 3rd Kyū certifies</p> },
        showPracticesLabels: { '3kyu': 'Show only 3rd Kyū practices' },
        locale: 'en',
        openRankLabel: 'View rank details',
        closeLabel: 'Close',
      }}
    />
  );
}

function renderList() {
  return render(list());
}

describe('PracticeList', () => {
  beforeEach(() => {
    query = '';
    mockAuth = { user: null, isLoading: false };
    mockReplace.mockClear();
  });

  it('opens with the section title, over the chips', () => {
    renderList();

    const title = screen.getByRole('heading', { level: 2, name: 'Practice Modules' });
    const chips = screen.getByRole('radiogroup', { name: 'Filter by rank' });
    expect(title.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('lists every practice under its section when no rank is chosen', () => {
    renderList();

    expect(screen.getByRole('heading', { name: 'Challenges' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Free play' })).toBeInTheDocument();
    for (const name of ['Coordinate Quiz', 'Board Symmetry', 'Route Planner', 'Puzzle']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('narrows to the rank in the URL and drops the section it leaves empty', () => {
    query = 'rank=3kyu';
    renderList();

    expect(screen.getByText('Route Planner')).toBeInTheDocument();
    expect(screen.queryByText('Coordinate Quiz')).toBeNull();
    expect(screen.queryByText('Board Symmetry')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Free play' })).toBeNull();
    expect(screen.getByRole('radio', { name: '3rd Kyū' })).toBeChecked();
  });

  it('shows the whole list for a rank without a chip or an old level link', () => {
    for (const stale of ['rank=1dan', 'rank=nonsense', 'level=beginner']) {
      query = stale;
      const { unmount } = renderList();
      expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
      expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
      unmount();
    }
  });

  it("opens a rank's introduction from a card's badge, with a way on to the rank's page", () => {
    renderList();

    fireEvent.click(screen.getByRole('button', { name: 'About 3rd Kyū' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('What 3rd Kyū certifies');
    expect(screen.getByText('View rank details').closest('a')).toHaveAttribute(
      'href',
      '/en/dojo/ranks/3kyu'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('narrows the list to the rank from its introduction, and brings the chips into sight', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { rerender } = renderList();

    fireEvent.click(screen.getByRole('button', { name: 'About 3rd Kyū' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show only 3rd Kyū practices' }));

    expect(mockReplace).toHaveBeenLastCalledWith('/en/practice?rank=3kyu', { scroll: false });
    expect(screen.queryByRole('dialog')).toBeNull();

    // Not before the narrowed list is drawn.
    expect(scrollIntoView).not.toHaveBeenCalled();
    query = 'rank=3kyu';
    rerender(list());
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toContainElement(
      screen.getByRole('radiogroup', { name: 'Filter by rank' })
    );
  });

  it('does not offer to narrow the list to the rank it is already narrowed to', () => {
    query = 'rank=3kyu';
    renderList();

    fireEvent.click(screen.getByRole('button', { name: 'About 3rd Kyū' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show only 3rd Kyū practices' })).toBeNull();
  });

  it('puts the chosen rank in the URL, and takes it out for All', () => {
    renderList();

    fireEvent.click(screen.getByRole('radio', { name: '5th Kyū' }));
    expect(mockReplace).toHaveBeenLastCalledWith('/en/practice?rank=5kyu', { scroll: false });

    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(mockReplace).toHaveBeenLastCalledWith('/en/practice', { scroll: false });
  });

  describe("the dojo's row", () => {
    const signIn = (standing: Awaited<ReturnType<typeof getPracticeListProgress>>) => {
      mockAuth = { user: { id: 'u1' }, isLoading: false };
      vi.mocked(getPracticeListProgress).mockResolvedValue(standing);
    };

    it('leads a guest to the dojo with the first rank as the goal, under the section title', () => {
      renderList();

      const row = screen.getByTestId('practice-dojo');
      expect(row).toHaveAttribute('href', '/en/dojo');
      expect(row).toHaveTextContent('Next goal: 5th Kyū · Learn 0 / 5');
      const title = screen.getByRole('heading', { level: 2, name: 'Practice Modules' });
      expect(title.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const chips = screen.getByRole('radiogroup', { name: 'Filter by rank' });
      expect(row.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows a player's own next goal, and no other rank's before it is read", async () => {
      signIn({ highest: '1kyu', progress: {}, nextStage: { stage: 'exam', done: 0, total: 1 } });
      renderList();

      const row = screen.getByTestId('practice-dojo');
      expect(row).toHaveTextContent(/^Dojo$/);
      await waitFor(() => expect(row).toHaveTextContent('Next goal: 1st Dan · Exam Not yet'));
    });

    it('still leads to the dojo once every rank is held', async () => {
      signIn({ highest: '1dan', progress: {}, nextStage: null });
      renderList();

      const row = screen.getByTestId('practice-dojo');
      await waitFor(() => expect(row).toHaveTextContent('1st Dan · Every rank earned'));
      expect(row).toHaveAttribute('href', '/en/dojo');
    });
  });
});
