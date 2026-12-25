import { fireEvent, render, screen, within } from '@testing-library/react';
import { NuqsTestingAdapter, type UrlUpdateEvent } from 'nuqs/adapters/testing';
import { describe, expect, it, vi } from 'vitest';

import { type KpiCategory, KpiOverview } from './KpiOverview';

const series = { total: 3, previousTotal: 2, avgPerDay: 1, daily: [], previousDaily: [] };

const categories: KpiCategory[] = [
  {
    key: 'newUsers',
    label: 'New Users',
    chartTitle: 'New Users per day',
    series,
    links: [{ href: '/admin/users', label: 'Users' }],
    breakdowns: [
      {
        key: 'platform',
        title: 'By platform',
        summary: '40% from the app',
        rows: [
          {
            key: 'ios',
            label: 'iOS',
            href: '/admin/users?platform=ios',
            total: 3,
            previousTotal: 2,
          },
        ],
      },
    ],
  },
  {
    key: 'likes',
    label: 'Likes',
    chartTitle: 'Likes per day',
    series,
    cardNote: '34.5% from visitors',
    links: [{ href: '/admin/activity-log?action=like', label: 'Activity Log' }],
    breakdowns: [{ key: 'target', title: 'By target', rows: [] }],
    detail: <p>Likes on a map</p>,
    children: [
      {
        key: 'comments',
        label: 'Comments',
        chartTitle: 'Comments per day',
        series,
        cardNote: 'by 2 members',
        links: [],
        breakdowns: [],
      },
    ],
  },
  {
    key: 'consent',
    label: 'Consent',
    chartTitle: 'Answers per day',
    series,
    rate: { share: 0.625, previousShare: 0.5 },
    links: [],
    breakdowns: [],
  },
];

function renderOverview(searchParams = '') {
  const onUrlUpdate = vi.fn<(event: UrlUpdateEvent) => void>();
  render(
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate} hasMemory>
      <KpiOverview
        categories={categories}
        labels={{
          perDaySuffix: '/ day',
          thisPeriod: 'This period',
          previousPeriod: 'Previous period',
          noComparison: 'No comparison',
          noData: 'No data',
          relatedPages: 'Related admin pages',
        }}
      />
    </NuqsTestingAdapter>
  );
  return onUrlUpdate;
}

describe('KpiOverview', () => {
  it('opens on the first metric with its breakdown and links', () => {
    renderOverview();

    const breakdown = screen.getByRole('region', { name: 'By platform' });
    expect(within(breakdown).getByRole('link', { name: 'iOS' })).toHaveAttribute(
      'href',
      '/admin/users?platform=ios'
    );
    expect(screen.getByRole('link', { name: 'Users' })).toHaveAttribute('href', '/admin/users');
    expect(within(breakdown).getByText('40% from the app')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'By target' })).toBeNull();
  });

  it('switches the breakdown and the links with the card, and records it in the URL', async () => {
    const onUrlUpdate = renderOverview();

    fireEvent.click(screen.getByRole('button', { name: /^Likes/ }));

    const breakdown = await screen.findByRole('region', { name: 'By target' });
    expect(within(breakdown).getByText('No data')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'By platform' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Activity Log' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
    await vi.waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(onUrlUpdate.mock.lastCall?.[0].searchParams.get('kpi')).toBe('likes');
  });

  it("shows a metric's own section only while the metric is selected", () => {
    renderOverview();
    expect(screen.queryByText('Likes on a map')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Likes/ }));
    expect(screen.getByText('Likes on a map')).toBeInTheDocument();
  });

  it("puts a metric's note on its card, selected or not", () => {
    renderOverview();
    const card = screen.getByRole('button', { name: /^Likes/ });
    expect(within(card).getByText('34.5% from visitors')).toBeInTheDocument();
  });

  it('leads with the rate on the card of a metric that is one', () => {
    renderOverview();
    const card = screen.getByRole('button', { name: /^Consent/ });
    expect(within(card).getByText('62.5%')).toBeInTheDocument();
    expect(within(card).getByText('+12.5 pt')).toBeInTheDocument();
  });

  it('opens the tabs of a category with metrics under it, and only then', () => {
    renderOverview();
    expect(screen.queryByRole('button', { name: /^Comments/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Likes/ }));

    const tabs = within(screen.getByRole('group', { name: 'Likes' }));
    expect(tabs.getByRole('button', { name: /^Likes/ })).toHaveAttribute('aria-pressed', 'true');
    expect(tabs.getByRole('button', { name: /^Comments/ })).toHaveTextContent('by 2 members');
  });

  it('keeps the category open while a metric under it is selected', () => {
    renderOverview('?kpi=comments');

    expect(screen.getByRole('heading', { name: 'Comments per day' })).toBeInTheDocument();
    const [card, tab] = screen.getAllByRole('button', { name: /^Likes/ });
    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(tab).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Likes on a map')).toBeNull();

    fireEvent.click(card);
    expect(screen.getByRole('heading', { name: 'Likes per day' })).toBeInTheDocument();
  });

  it('restores the metric the URL names', () => {
    renderOverview('?kpi=likes');
    expect(screen.getByRole('heading', { name: 'Likes per day' })).toBeInTheDocument();
  });

  it('falls back to the first metric for an unknown name', () => {
    renderOverview('?kpi=nope');
    expect(screen.getByRole('heading', { name: 'New Users per day' })).toBeInTheDocument();
  });
});
