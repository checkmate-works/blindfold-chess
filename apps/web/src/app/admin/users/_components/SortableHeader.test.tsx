import { createTranslator } from 'next-intl';

import type { ServerTranslator } from '@/i18n/translator';
import messages from '@/messages/en.json';
import type { User } from '@supabase/supabase-js';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type EngagementSort, parseEngagementSort } from '../_lib/engagement-sort';
import { EMPTY_ADMIN_USER_FILTERS } from '../_lib/filters';
import { fetchUsersPageData } from '../_lib/queries';
import { SortableHeader } from './SortableHeader';
import { UsersListTab } from './UsersListTab';

vi.mock('../_lib/queries', () => ({
  fetchUsersPageData: vi.fn(),
  getSignupMethod: () => 'email',
}));
// Reads and writes the URL through nuqs, which needs an adapter; the badges
// have no part in sorting.
vi.mock('./ActiveFilters', () => ({
  ActiveFilters: ({ activeName }: { activeName: string }) => <p>{activeName}</p>,
}));
vi.mock('../../_components/AdminPaginationNav', () => ({
  AdminPaginationNav: ({ buildHref }: { buildHref: (page: number) => string }) => (
    <a href={buildHref(2)}>Next page</a>
  ),
}));

afterEach(cleanup);

const activeFilters = {
  ...EMPTY_ADMIN_USER_FILTERS,
  activeFilter: '2026-11-26..2026-12-23.all',
};

/** Query string of the link with this accessible name. */
function paramsOf(name: string | RegExp): Record<string, string> {
  const href = screen.getByRole('link', { name }).getAttribute('href') ?? '';
  return Object.fromEntries(new URL(href, 'https://example.com').searchParams);
}

describe('SortableHeader', () => {
  function renderHeader(sort: EngagementSort) {
    render(
      <SortableHeader
        column="expEarned"
        label="Exp earned"
        sortByLabel="Sort by Exp earned"
        filters={activeFilters}
        sort={sort}
      />
    );
    return screen.getByRole('link');
  }

  it('links to the first page sorted by its column, highest first', () => {
    const link = renderHeader({ key: 'activeDays', direction: 'desc' });

    expect(link).toHaveAccessibleName('Sort by Exp earned');
    expect(link).toHaveTextContent(/^Exp earned$/);
    expect(paramsOf('Sort by Exp earned')).toEqual({
      page: '1',
      active: activeFilters.activeFilter,
      sort: 'expEarned',
    });
  });

  it('shows the direction and links to the reverse when already sorted by', () => {
    const link = renderHeader({ key: 'expEarned', direction: 'desc' });

    expect(link).toHaveAccessibleName('Sort by Exp earned ▼');
    expect(link).toHaveTextContent('▼');
    expect(paramsOf(/Exp earned/)).toMatchObject({ sort: 'expEarned', dir: 'asc' });
  });

  it('links back to descending from ascending', () => {
    const link = renderHeader({ key: 'expEarned', direction: 'asc' });

    expect(link).toHaveTextContent('▲');
    expect(paramsOf(/Exp earned/)).not.toHaveProperty('dir');
  });
});

describe('UsersListTab', () => {
  const user = { id: 'user-1', email: 'a@example.com', created_at: '2026-01-01T00:00:00Z' } as User;
  const engagement = {
    userId: user.id,
    activeDays: 9,
    practiceDays: 8,
    contributionDays: 3,
    lastActiveDate: '2026-12-20',
    expEarned: 1234,
  };
  const t = createTranslator({
    locale: 'en',
    messages,
    namespace: 'Admin',
  }) as unknown as ServerTranslator;
  const names = {} as never;

  beforeEach(() => {
    vi.mocked(fetchUsersPageData).mockImplementation(async (_client, _page, filters) => ({
      users: [user],
      currentPage: 1,
      totalPages: 2,
      totalCount: 21,
      profileMap: new Map(),
      roleMap: new Map(),
      banReasonMap: new Map(),
      signupPlatformMap: new Map(),
      timeZoneCountryMap: new Map(),
      engagementMap: new Map(filters.activeFilter ? [[user.id, engagement]] : []),
    }));
  });

  async function renderTab(filters: typeof activeFilters, sort: EngagementSort) {
    render(
      await UsersListTab({
        adminClient: {} as never,
        page: 1,
        filters,
        sort,
        providerNames: names,
        platformNames: names,
        t,
      })
    );
    const texts = (role: string) => screen.getAllByRole(role).map((cell) => cell.textContent);
    return { headers: texts('columnheader'), cells: texts('cell') };
  }

  it('has neither engagement columns nor sort links without an active members filter', async () => {
    const { headers, cells } = await renderTab(
      EMPTY_ADMIN_USER_FILTERS,
      parseEngagementSort('expEarned', 'asc')
    );

    expect(headers).toHaveLength(8);
    expect(cells).toHaveLength(8);
    expect(screen.queryByRole('link', { name: /^Sort by/ })).toBeNull();
    expect(paramsOf('Next page')).toEqual({ page: '2' });
  });

  it('puts the engagement columns before the last one with an active members filter', async () => {
    const { headers, cells } = await renderTab(activeFilters, parseEngagementSort('', ''));

    expect(headers.slice(7)).toEqual([
      'Active days▼',
      'Practice days',
      'Contribution days',
      'Exp earned',
      'Last active',
      'Details',
    ]);
    expect(cells.slice(7)).toEqual(['9', '8', '3', '1,234', '2026-12-20', 'Details']);
  });

  it('keeps the sort when paging', async () => {
    const sort = parseEngagementSort('expEarned', 'asc');
    await renderTab(activeFilters, sort);

    expect(fetchUsersPageData).toHaveBeenLastCalledWith({}, 1, activeFilters, sort);
    expect(paramsOf('Next page')).toMatchObject({ page: '2', sort: 'expEarned', dir: 'asc' });
  });

  it('names the filter for every region', async () => {
    await renderTab(activeFilters, parseEngagementSort('', ''));

    expect(screen.getByText('All regions, 2026-11-26 – 2026-12-23')).toBeInTheDocument();
  });
});
