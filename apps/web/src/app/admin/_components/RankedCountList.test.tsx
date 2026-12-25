import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RankedCountList } from './RankedCountList';

const rows = [
  { key: 'jp', label: 'Japan', count: 3 },
  { key: 'us', label: 'United States', count: 1 },
];

describe('RankedCountList', () => {
  it('gives shares of the total it is told, not of the largest row', () => {
    render(<RankedCountList rows={rows} shareOf={4} />);
    const [japan, unitedStates] = screen.getAllByRole('listitem');
    expect(japan).toHaveTextContent('75.0%');
    expect(unitedStates).toHaveTextContent('25.0%');
  });

  it('leaves shares out by default', () => {
    render(<RankedCountList rows={rows} />);
    expect(screen.queryByText(/%/)).toBeNull();
  });
});
