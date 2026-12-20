import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeList, type PracticeListItem } from './PracticeList';

const mockReplace = vi.fn();
let query = '';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => '/en/practice',
  useSearchParams: () => new URLSearchParams(query),
}));

const items: PracticeListItem[] = [
  { key: 'coordinate-quiz', rank: '5kyu', challenge: true, card: <p>Coordinate Quiz</p> },
  { key: 'board-symmetry', rank: null, challenge: true, card: <p>Board Symmetry</p> },
  { key: 'route-planner', rank: '3kyu', challenge: true, card: <p>Route Planner</p> },
  { key: 'puzzle', rank: '2kyu', challenge: false, card: <p>Puzzle</p> },
];

function renderList() {
  return render(
    <PracticeList
      items={items}
      ranks={[
        { slug: '5kyu', label: '5th Kyū' },
        { slug: '3kyu', label: '3rd Kyū' },
        { slug: '2kyu', label: '2nd Kyū' },
      ]}
      allLabel="All"
      filterLabel="Filter by rank"
      challengeHeading="Challenges"
      freePlayHeading="Free play"
    />
  );
}

describe('PracticeList', () => {
  beforeEach(() => {
    query = '';
    mockReplace.mockClear();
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
      expect(screen.getAllByRole('heading')).toHaveLength(2);
      expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
      unmount();
    }
  });

  it('puts the chosen rank in the URL, and takes it out for All', () => {
    renderList();

    fireEvent.click(screen.getByRole('radio', { name: '5th Kyū' }));
    expect(mockReplace).toHaveBeenLastCalledWith('/en/practice?rank=5kyu', { scroll: false });

    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(mockReplace).toHaveBeenLastCalledWith('/en/practice', { scroll: false });
  });
});
