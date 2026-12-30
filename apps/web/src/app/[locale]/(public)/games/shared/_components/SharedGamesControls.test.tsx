import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SharedGamesControls } from './SharedGamesControls';

const push = vi.fn();
vi.mock('@/i18n/routing', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/i18n/use-safe-translations');

describe('SharedGamesControls', () => {
  beforeEach(() => push.mockReset());

  it("narrows to the viewer's own games in the order chosen", () => {
    render(<SharedGamesControls view={{ sort: 'strong', mineOnly: false }} offersMineOnly />);
    fireEvent.click(screen.getByRole('checkbox'));

    expect(push).toHaveBeenCalledExactlyOnceWith('/games/shared?sort=strong&mine=1');
  });

  it('keeps the filter when the order changes, and drops it when unchecked', () => {
    render(<SharedGamesControls view={{ sort: 'new', mineOnly: true }} offersMineOnly />);
    expect(screen.getByRole('checkbox')).toBeChecked();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'clean' } });
    expect(push).toHaveBeenLastCalledWith('/games/shared?sort=clean&mine=1');

    fireEvent.click(screen.getByRole('checkbox'));
    expect(push).toHaveBeenLastCalledWith(expect.not.stringContaining('mine'));
  });

  it('offers no filter to a viewer with no game of their own', () => {
    render(<SharedGamesControls view={{ sort: 'new', mineOnly: false }} offersMineOnly={false} />);

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });
});
