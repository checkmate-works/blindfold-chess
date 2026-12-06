import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PositionDetailLayout } from './PositionDetailLayout';

// The page shell is covered by its own tests; here it only has to hold the
// content so the layout's own columns can be inspected.
vi.mock('@/app/[locale]/_components', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  ScrollToHashOnMount: () => null,
}));

function columnsOf(container: HTMLElement) {
  return container.querySelector('.lg\\:grid-cols-3');
}

describe('PositionDetailLayout', () => {
  it('puts the aside beside the position in the two-column grid', () => {
    const { container } = render(
      <PositionDetailLayout
        title="t"
        locale="en"
        breadcrumbItems={[]}
        aside={<p data-testid="aside" />}
        discussion={<p data-testid="discussion" />}
      >
        <p data-testid="position" />
      </PositionDetailLayout>
    );

    expect(columnsOf(container)).toContainElement(screen.getByTestId('aside'));
    expect(columnsOf(container)).toContainElement(screen.getByTestId('discussion'));
  });

  it('is one column as wide as the panel when there is no aside', () => {
    const { container } = render(
      <PositionDetailLayout title="t" locale="en" breadcrumbItems={[]}>
        <p data-testid="position" />
      </PositionDetailLayout>
    );

    expect(screen.getByTestId('position')).toBeInTheDocument();
    expect(columnsOf(container)).toBeNull();
  });
});
