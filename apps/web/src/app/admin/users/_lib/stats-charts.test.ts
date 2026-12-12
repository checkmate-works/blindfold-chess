import { describe, expect, it } from 'vitest';

import { EMPTY_ADMIN_USER_FILTERS } from './filters';
import { buildUserStatsHref } from './stats-charts';

describe('buildUserStatsHref', () => {
  it('leaves the default chart out of the URL', () => {
    expect(buildUserStatsHref('country', EMPTY_ADMIN_USER_FILTERS)).toBe('/admin/users/stats');
  });

  it('names any other chart', () => {
    expect(buildUserStatsHref('streak', EMPTY_ADMIN_USER_FILTERS)).toBe(
      '/admin/users/stats?chart=streak'
    );
  });

  it('keeps the population filters when switching charts', () => {
    const href = buildUserStatsHref('rank', {
      statusFilter: 'active',
      providerFilter: 'google',
      platformFilter: 'ios',
    });
    expect(href).toBe('/admin/users/stats?chart=rank&status=active&provider=google&platform=ios');
  });
});
