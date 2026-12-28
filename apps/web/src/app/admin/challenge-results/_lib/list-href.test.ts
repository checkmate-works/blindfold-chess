import { describe, expect, it } from 'vitest';

import { recordedResultsHref } from './list-href';

const period = { startDate: '2026-12-01', endDate: '2026-12-28' };

describe('recordedResultsHref', () => {
  it('carries the platform and the period, and includes removed results', () => {
    expect(recordedResultsHref({ platform: 'ios', period })).toBe(
      '/admin/challenge-results?platform=ios&from=2026-12-01&to=2026-12-28&status=all'
    );
  });

  it('leaves out the platform for every platform, and the period for all time', () => {
    expect(recordedResultsHref({ platform: null, period })).toBe(
      '/admin/challenge-results?from=2026-12-01&to=2026-12-28&status=all'
    );
    expect(recordedResultsHref({ platform: 'web' })).toBe(
      '/admin/challenge-results?platform=web&status=all'
    );
  });
});
