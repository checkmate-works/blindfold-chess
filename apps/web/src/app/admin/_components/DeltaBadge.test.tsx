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

  it('colours no change the same either way', () => {
    expect(classesFor(1, 1, true)).toBe(classesFor(1, 1));
  });
});
