import { describe, expect, it } from 'vitest';

import { type AdminUserFilters, buildAdminUsersHref } from './filters';

function makeFilters(overrides: Partial<AdminUserFilters> = {}): AdminUserFilters {
  return {
    statusFilter: '',
    countryFilter: '',
    rankFilter: '',
    levelFilter: '',
    streakFilter: '',
    providerFilter: '',
    platformFilter: '',
    activeFilter: '',
    usernameFilter: '',
    ...overrides,
  };
}

describe('buildAdminUsersHref', () => {
  it('always sets page', () => {
    const href = buildAdminUsersHref(makeFilters(), 1);
    expect(href).toBe('/admin/users?page=1');
  });

  it('omits empty filter values from the query string', () => {
    const href = buildAdminUsersHref(makeFilters(), 3);
    expect(href).not.toContain('status=');
    expect(href).not.toContain('country=');
    expect(href).not.toContain('rank=');
    expect(href).not.toContain('level=');
    expect(href).not.toContain('streak=');
    expect(href).not.toContain('provider=');
    expect(href).not.toContain('platform=');
    expect(href).not.toContain('username=');
  });

  it('includes non-empty username filter', () => {
    const href = buildAdminUsersHref(makeFilters({ usernameFilter: 'alice' }), 1);
    expect(href).toBe('/admin/users?page=1&username=alice');
  });

  it('includes non-empty platform filter', () => {
    const href = buildAdminUsersHref(makeFilters({ platformFilter: 'ios' }), 1);
    expect(href).toBe('/admin/users?page=1&platform=ios');
  });

  it('includes non-empty active members filter', () => {
    const activeFilter = '2026-11-26..2026-12-23.JP';
    const href = buildAdminUsersHref(makeFilters({ activeFilter }), 1);
    expect(href).toBe(`/admin/users?page=1&active=${activeFilter}`);
  });

  it('includes non-empty status filter', () => {
    const href = buildAdminUsersHref(makeFilters({ statusFilter: 'banned' }), 2);
    expect(href).toBe('/admin/users?page=2&status=banned');
  });

  it('includes non-empty country filter', () => {
    const href = buildAdminUsersHref(makeFilters({ countryFilter: 'JP' }), 1);
    expect(href).toBe('/admin/users?page=1&country=JP');
  });

  it('includes non-empty rank filter', () => {
    const href = buildAdminUsersHref(makeFilters({ rankFilter: 'shodan' }), 1);
    expect(href).toBe('/admin/users?page=1&rank=shodan');
  });

  it('includes non-empty streak filter', () => {
    const href = buildAdminUsersHref(makeFilters({ streakFilter: '30plus' }), 1);
    expect(href).toBe('/admin/users?page=1&streak=30plus');
  });

  it('includes non-empty level filter', () => {
    const href = buildAdminUsersHref(makeFilters({ levelFilter: '5-9' }), 1);
    expect(href).toBe('/admin/users?page=1&level=5-9');
  });

  it('includes non-empty provider filter', () => {
    const href = buildAdminUsersHref(makeFilters({ providerFilter: 'google' }), 1);
    expect(href).toBe('/admin/users?page=1&provider=google');
  });

  it('combines all filters when present', () => {
    const href = buildAdminUsersHref(
      makeFilters({
        statusFilter: 'active',
        countryFilter: 'US',
        rankFilter: 'ikkyu',
        providerFilter: 'email',
      }),
      5
    );
    expect(href).toContain('page=5');
    expect(href).toContain('status=active');
    expect(href).toContain('country=US');
    expect(href).toContain('rank=ikkyu');
    expect(href).toContain('provider=email');
  });

  it('mixes empty and non-empty filters correctly', () => {
    const href = buildAdminUsersHref(
      makeFilters({ statusFilter: 'banned', rankFilter: 'shodan' }),
      2
    );
    expect(href).toBe('/admin/users?page=2&status=banned&rank=shodan');
  });
});

describe('buildAdminUsersHref with a sort', () => {
  const filters = makeFilters({ activeFilter: '2026-11-26..2026-12-23.JP' });
  const filteredHref = buildAdminUsersHref(filters, 2);

  it('writes the column, and the direction only when ascending', () => {
    expect(buildAdminUsersHref(filters, 2, { key: 'expEarned', direction: 'desc' })).toBe(
      `${filteredHref}&sort=expEarned`
    );
    expect(buildAdminUsersHref(filters, 2, { key: 'activeDays', direction: 'asc' })).toBe(
      `${filteredHref}&sort=activeDays&dir=asc`
    );
  });

  it('leaves out the default sort', () => {
    expect(buildAdminUsersHref(filters, 2, { key: 'activeDays', direction: 'desc' })).toBe(
      filteredHref
    );
  });

  it('leaves out a sort that has no active members filter to apply to', () => {
    expect(buildAdminUsersHref(makeFilters(), 1, { key: 'expEarned', direction: 'asc' })).toBe(
      '/admin/users?page=1'
    );
  });
});
