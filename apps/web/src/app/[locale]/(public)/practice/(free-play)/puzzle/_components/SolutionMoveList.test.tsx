import type { PieceColor } from '@blindfold-chess/types';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SolutionMoveList } from './SolutionMoveList';

// The side disc (`SideMark`) is an aria-hidden `<svg>` with no text, so it is
// found structurally; which side it shows is its fill class, the theme's
// White or Black disc colour.
function getSideMark(li: HTMLElement): SVGElement {
  const marker = li.querySelector('svg');
  if (!marker) throw new Error('expected a side disc inside the listitem');
  return marker;
}

function expectMarkerColor(li: HTMLElement, color: PieceColor): void {
  const marker = getSideMark(li);
  const classes = marker.getAttribute('class') ?? '';
  expect(classes).toContain(color === 'w' ? 'fill-side-white' : 'fill-side-black');
  expect(classes).not.toContain(color === 'w' ? 'fill-side-black' : 'fill-side-white');
}

describe('SolutionMoveList', () => {
  it('alternates white/black side discs starting from white when firstTurn === "w"', () => {
    render(
      <SolutionMoveList
        moves={['h5', 'Nh2', 'Bg3']}
        firstTurn="w"
        onRemoveLast={() => {}}
        removeAriaLabel="remove"
      />
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expectMarkerColor(items[0]!, 'w');
    expectMarkerColor(items[1]!, 'b');
    expectMarkerColor(items[2]!, 'w');
  });

  it('alternates black/white side discs starting from black when firstTurn === "b"', () => {
    render(
      <SolutionMoveList
        moves={['Qxh1', 'Kxh1', 'Rd1+']}
        firstTurn="b"
        onRemoveLast={() => {}}
        removeAriaLabel="remove"
      />
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expectMarkerColor(items[0]!, 'b');
    expectMarkerColor(items[1]!, 'w');
    expectMarkerColor(items[2]!, 'b');
  });

  it('renders the remove button only on the last chip', () => {
    render(
      <SolutionMoveList
        moves={['e4', 'e5', 'Nf3']}
        firstTurn="w"
        onRemoveLast={() => {}}
        removeAriaLabel="remove last"
      />
    );

    const removeButtons = screen.getAllByRole('button', { name: 'remove last' });
    expect(removeButtons).toHaveLength(1);
    const items = screen.getAllByRole('listitem');
    // Last item is the one containing the button.
    expect(within(items[2]!).getByRole('button', { name: 'remove last' })).toBeInTheDocument();
  });

  it('returns null when moves is empty', () => {
    const { container } = render(
      <SolutionMoveList moves={[]} firstTurn="w" onRemoveLast={() => {}} removeAriaLabel="rm" />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
