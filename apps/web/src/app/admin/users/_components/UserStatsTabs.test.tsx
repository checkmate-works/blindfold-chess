import { fireEvent, render, screen } from '@testing-library/react';
import { NuqsTestingAdapter, type UrlUpdateEvent } from 'nuqs/adapters/testing';
import { describe, expect, it, vi } from 'vitest';

import { UserStatsTabs } from './UserStatsTabs';

const labels = {
  group: 'Charts',
  country: 'Country',
  rank: 'Rank',
  level: 'Level',
  streak: 'Streak',
};

function renderTabs(searchParams: string) {
  const onUrlUpdate = vi.fn<(event: UrlUpdateEvent) => void>();
  render(
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate} hasMemory>
      <UserStatsTabs labels={labels} />
    </NuqsTestingAdapter>
  );
  return onUrlUpdate;
}

describe('UserStatsTabs', () => {
  it('asks the server for the chosen chart and keeps what the other view selected', async () => {
    const onUrlUpdate = renderTabs('?view=summary&kpi=likes&from=2026-12-01');

    fireEvent.click(screen.getByRole('button', { name: 'Rank' }));

    await vi.waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    const update = onUrlUpdate.mock.lastCall?.[0];
    expect(Object.fromEntries(update?.searchParams ?? [])).toEqual({
      view: 'summary',
      kpi: 'likes',
      from: '2026-12-01',
      chart: 'rank',
    });
    expect(update?.options.shallow).toBe(false);
  });

  it('opens on the first chart for an unknown name', () => {
    renderTabs('?chart=signup-method');
    expect(screen.getByRole('button', { name: 'Country' })).toHaveAttribute('aria-pressed', 'true');
  });
});
