import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DeltaBadge } from './DeltaBadge';

/** The badge's classes for a change, to compare one colour with another. */
function classesFor(current: number, previous: number, lowerIsBetter?: boolean): string {
  const { unmount } = render(
    <DeltaBadge
      current={current}
      previous={previous}
      noComparisonLabel="No comparison"
      lowerIsBetter={lowerIsBetter}
    />
  );
  const { className } = screen.getByText(/%$/);
  unmount();
  return className;
}

describe('DeltaBadge', () => {
  it('swaps the colours of growth and decline where lower is better', () => {
    expect(classesFor(2, 1)).not.toBe(classesFor(1, 2));
    expect(classesFor(2, 1, true)).toBe(classesFor(1, 2));
    expect(classesFor(1, 2, true)).toBe(classesFor(2, 1));
  });

  it('shows the change of a rate in points', () => {
    render(<DeltaBadge isRate current={0.5} previous={0.4} noComparisonLabel="No comparison" />);
    expect(screen.getByText('+10.0 pt')).toBeInTheDocument();
  });

  it('compares a rate with a previous rate of zero, but not with a missing one', () => {
    const { rerender } = render(
      <DeltaBadge isRate current={0.5} previous={0} noComparisonLabel="No comparison" />
    );
    expect(screen.getByText('+50.0 pt')).toBeInTheDocument();
    rerender(<DeltaBadge isRate current={0.5} previous={null} noComparisonLabel="No comparison" />);
    expect(screen.getByText('No comparison')).toBeInTheDocument();
  });

  it('colours no change the same either way', () => {
    expect(classesFor(1, 1, true)).toBe(classesFor(1, 1));
  });
});
