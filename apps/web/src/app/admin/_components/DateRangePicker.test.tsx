import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { withNuqsTestingAdapter } from 'nuqs/adapters/testing';
import { describe, expect, it, vi } from 'vitest';

import { daysAgo, today, yesterday } from '../_lib/date-utils';
import { DateRangePicker } from './DateRangePicker';

const labels = {
  from: 'From',
  to: 'To',
  today: 'Today',
  yesterday: 'Yesterday',
  past7days: 'Past 7 days',
  past28days: 'Past 28 days',
  past90days: 'Past 90 days',
};

describe('DateRangePicker', () => {
  it.each([
    { name: 'Today', day: today() },
    { name: 'Yesterday', day: yesterday() },
  ])('selects $name alone, as both ends of the period', async ({ name, day }) => {
    const onUrlUpdate = vi.fn();
    render(<DateRangePicker startDate={daysAgo(28)} endDate={today()} labels={labels} />, {
      wrapper: withNuqsTestingAdapter({ onUrlUpdate }),
    });

    fireEvent.click(screen.getByRole('button', { name }));

    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalledOnce());
    const { searchParams } = onUrlUpdate.mock.calls[0][0];
    expect(searchParams.get('from')).toBe(day);
    expect(searchParams.get('to')).toBe(day);
  });

  it.each([
    { name: 'Today', day: today() },
    { name: 'Yesterday', day: yesterday() },
  ])('marks only $name when the period is that day', ({ name, day }) => {
    render(<DateRangePicker startDate={day} endDate={day} labels={labels} />, {
      wrapper: withNuqsTestingAdapter(),
    });

    const pressed = screen.getAllByRole('button', { pressed: true });
    expect(pressed.map((button) => button.textContent)).toEqual([name]);
  });
});
