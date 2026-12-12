import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SignupPlatformIcon } from './SignupPlatformIcon';

afterEach(cleanup);

describe('SignupPlatformIcon', () => {
  it.each([
    ['web', 'Web'],
    ['ios', 'iOS'],
    ['android', 'Android'],
  ] as const)('renders %s as an icon named by its label', (platform, label) => {
    render(<SignupPlatformIcon platform={platform} label={label} />);

    const icon = screen.getByRole('img', { name: label });
    expect(icon).toHaveAttribute('title', label);
    expect(icon.querySelector('svg')).not.toBeNull();
  });

  it('falls back to the text label when no platform was recorded', () => {
    render(<SignupPlatformIcon platform={null} label="Not recorded" />);

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('Not recorded')).toBeInTheDocument();
  });
});
