import { FaCheck, FaEquals, FaPause, FaTimes } from 'react-icons/fa';
import { describe, expect, it } from 'vitest';

import type { GameOutcome } from '@/lib/games/saved-game-types';

import { getStatusIcon, getStatusStyles } from './game-display-utils';

describe('getStatusStyles', () => {
  it.each([
    ['win', 'text-success bg-success/10'],
    ['loss', 'text-destructive bg-destructive/10'],
    ['draw', 'text-warning bg-warning/10'],
    ['in_progress', 'text-info bg-info/10'],
  ] as const)('colours %s as %s', (status, classes) => {
    expect(getStatusStyles(status)).toBe(classes);
  });

  it('colours a stored status outside the union as a game in progress', () => {
    expect(getStatusStyles('abandoned' as GameOutcome)).toBe('text-info bg-info/10');
  });
});

describe('getStatusIcon', () => {
  it.each([
    ['win', FaCheck],
    ['loss', FaTimes],
    ['draw', FaEquals],
    ['in_progress', FaPause],
  ] as const)('marks %s with its icon', (status, icon) => {
    expect(getStatusIcon(status)).toBe(icon);
  });

  it('marks a stored status outside the union as a game in progress', () => {
    expect(getStatusIcon('abandoned' as GameOutcome)).toBe(FaPause);
  });
});
