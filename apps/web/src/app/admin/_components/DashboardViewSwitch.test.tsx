import { fireEvent, render, screen } from '@testing-library/react';
import { NuqsTestingAdapter, type UrlUpdateEvent } from 'nuqs/adapters/testing';
import { describe, expect, it, vi } from 'vitest';

import { DashboardViewSwitch } from './DashboardViewSwitch';

function renderSwitch(searchParams = '') {
  const onUrlUpdate = vi.fn<(event: UrlUpdateEvent) => void>();
  render(
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate} hasMemory>
      <DashboardViewSwitch
        labels={{ group: 'Figures to show', period: 'By Period', summary: 'Summary' }}
      />
    </NuqsTestingAdapter>
  );
  return onUrlUpdate;
}

describe('DashboardViewSwitch', () => {
  it('opens on the period view', () => {
    renderSwitch();
    expect(screen.getByRole('button', { name: 'By Period' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('asks the server for the other view and keeps the period and the KPI', async () => {
    const onUrlUpdate = renderSwitch('?from=2026-12-01&to=2026-12-07&kpi=likes');

    fireEvent.click(screen.getByRole('button', { name: 'Summary' }));

    await vi.waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    const [event] = onUrlUpdate.mock.lastCall!;
    expect(Object.fromEntries(event.searchParams)).toEqual({
      from: '2026-12-01',
      to: '2026-12-07',
      kpi: 'likes',
      view: 'summary',
    });
    expect(event.options.shallow).toBe(false);
  });
});
