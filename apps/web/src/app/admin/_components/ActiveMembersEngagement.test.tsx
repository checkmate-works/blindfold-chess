import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ActiveEngagementOverview, TopMember } from '../_lib/active-engagement';
import { ActiveMembersEngagement } from './ActiveMembersEngagement';

vi.mock('next-intl/server');

const period = { startDate: '2026-11-26', endDate: '2026-12-23' };

const alice: TopMember = {
  userId: '2f6b870a-5d40-48ae-9593-255001528a21',
  username: 'alice',
  activeDays: 21,
  practiceDays: 20,
  contributionDays: 6,
  expEarned: 1234,
  lastActiveDate: '2026-12-22',
};

const overview: ActiveEngagementOverview = {
  stickiness: 0.1234,
  frequency: [
    { bucket: 'd1', total: 2, previousTotal: 1 },
    { bucket: 'd2_3', total: 5, previousTotal: 5 },
    { bucket: 'd4_7', total: 0, previousTotal: 0 },
    { bucket: 'd8plus', total: 3, previousTotal: 4 },
  ],
  lifecycle: { new: 4, retained: 5, returned: 1, churned: 7 },
  topMembers: [alice],
};

async function renderEngagement(overrides: Partial<ActiveEngagementOverview> = {}) {
  render(await ActiveMembersEngagement({ engagement: { ...overview, ...overrides }, period }));
}

function rowOf(label: string): HTMLElement {
  const row = screen.getByText(label).closest('li');
  if (!row) throw new Error(`no row for ${label}`);
  return row;
}

describe('ActiveMembersEngagement', () => {
  it('shows the stickiness as a percentage', async () => {
    await renderEngagement();

    expect(screen.getByText('12.3%')).toBeInTheDocument();
  });

  it('says there is no data instead of a stickiness when nobody was active', async () => {
    await renderEngagement({ stickiness: null });

    expect(screen.getByText('dashboardKpi.noData')).toBeInTheDocument();
    expect(screen.queryByText('0%')).toBeNull();
  });

  it('keeps the active-days groups in the order of the scale, not of their size', async () => {
    await renderEngagement();

    const labels = screen
      .getAllByText(/^dashboardKpi\.frequencyBuckets\./)
      .map((label) => label.textContent);
    expect(labels).toEqual([
      'dashboardKpi.frequencyBuckets.d1',
      'dashboardKpi.frequencyBuckets.d2_3',
      'dashboardKpi.frequencyBuckets.d4_7',
      'dashboardKpi.frequencyBuckets.d8plus',
    ]);
  });

  it('draws each group as its share of all active members, with its change', async () => {
    await renderEngagement();

    const row = rowOf('dashboardKpi.frequencyBuckets.d2_3');
    expect(row.querySelector('[style]')).toHaveStyle({ width: '50%' });
    expect(within(row).getByText('5')).toBeInTheDocument();
    expect(within(rowOf('dashboardKpi.frequencyBuckets.d1')).getByText('+100.0%')).toBeVisible();
  });

  it('lists the churned apart from the groups that make up the active members', async () => {
    await renderEngagement();

    for (const key of ['new', 'retained', 'returned']) {
      expect(screen.getByText(`dashboardKpi.lifecycle.${key}`).closest('ul')).not.toBeNull();
    }
    const churned = screen.getByText('dashboardKpi.lifecycle.churned');
    expect(churned.closest('ul')).toBeNull();
    expect(churned.parentElement).toHaveTextContent('7');
    expect(screen.queryByText('dashboardKpi.lifecycleUnavailable')).toBeNull();
  });

  it('shows only a note when the previous period is not fully on record', async () => {
    await renderEngagement({ lifecycle: null });

    expect(screen.getByText('dashboardKpi.lifecycleUnavailable')).toBeInTheDocument();
    expect(screen.queryByText(/^dashboardKpi\.lifecycle\./)).toBeNull();
  });

  it('links each of the most active members to their admin detail page', async () => {
    await renderEngagement();

    const link = screen.getByRole('link', { name: 'alice' });
    expect(link).toHaveAttribute('href', `/admin/users/${alice.userId}`);
    const cells = within(link.closest('tr') as HTMLElement).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      'alice',
      '21',
      '20',
      '6',
      '1,234',
      '2026-12-22',
    ]);
  });

  it('identifies a member without a username by the start of the id', async () => {
    await renderEngagement({ topMembers: [{ ...alice, username: null }] });

    expect(screen.getByRole('link', { name: /2f6b870a/ })).toHaveAttribute(
      'href',
      `/admin/users/${alice.userId}`
    );
  });

  it('links to all active members of the period, whatever their region', async () => {
    await renderEngagement();

    const href = screen
      .getByRole('link', { name: 'dashboardKpi.topMembersViewAll' })
      .getAttribute('href');
    const url = new URL(href ?? '', 'https://example.com');
    expect(url.pathname).toBe('/admin/users');
    expect(url.searchParams.get('active')).toBe('2026-11-26..2026-12-23.all');
  });

  it('says there is no data when there are no members to list', async () => {
    await renderEngagement({ topMembers: [] });

    expect(within(screen.getByRole('table')).getByText('dashboardKpi.noData')).toBeInTheDocument();
  });
});
