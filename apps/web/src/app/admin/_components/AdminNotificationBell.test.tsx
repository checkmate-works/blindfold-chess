import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminNotificationBell } from './AdminNotificationBell';

const mocks = vi.hoisted(() => ({ count: vi.fn(), pathname: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: mocks.pathname }));
vi.mock('../notifications/_actions/markNotificationsRead', () => ({
  getUnreadNotificationCount: mocks.count,
}));

afterEach(cleanup);
beforeEach(() => {
  mocks.pathname.mockReturnValue('/admin');
});

const bell = (initialCount: number, renderedAt = 1) => (
  <AdminNotificationBell
    initialCount={initialCount}
    renderedAt={renderedAt}
    label="Notifications"
  />
);

describe('AdminNotificationBell', () => {
  it('links to the inbox and shows the unread count it was rendered with', () => {
    mocks.count.mockReturnValue(new Promise(() => {}));
    render(bell(4));

    const link = screen.getByRole('link', { name: 'Notifications (4 unread)' });
    expect(link).toHaveAttribute('href', '/admin/notifications');
    expect(screen.getByTestId('admin-notification-count')).toHaveTextContent('4');
  });

  it('shows no badge when nothing is unread', async () => {
    mocks.count.mockResolvedValue(0);
    render(bell(0));

    expect(screen.getByRole('link', { name: 'Notifications' })).toBeTruthy();
    await waitFor(() => expect(mocks.count).toHaveBeenCalled());
    expect(screen.queryByTestId('admin-notification-count')).toBeNull();
  });

  it('caps a large count so the badge stays one line', () => {
    mocks.count.mockReturnValue(new Promise(() => {}));
    render(bell(250));

    expect(screen.getByTestId('admin-notification-count')).toHaveTextContent('99+');
  });

  it('asks for the count again after a navigation, since the layout is not rendered again', async () => {
    mocks.count.mockResolvedValue(2);
    const view = render(bell(2));
    await waitFor(() => expect(mocks.count).toHaveBeenCalledTimes(1));

    mocks.count.mockResolvedValue(5);
    mocks.pathname.mockReturnValue('/admin/users');
    view.rerender(bell(2));

    await waitFor(() =>
      expect(screen.getByTestId('admin-notification-count')).toHaveTextContent('5')
    );
  });

  it('prefers the count of a newer layout render over one fetched before it', async () => {
    mocks.count.mockResolvedValue(5);
    const view = render(bell(2));
    await waitFor(() =>
      expect(screen.getByTestId('admin-notification-count')).toHaveTextContent('5')
    );

    // The layout was rendered again (after "Mark all read"): its count is newer.
    mocks.count.mockReturnValue(new Promise(() => {}));
    view.rerender(bell(0, 2));

    expect(screen.queryByTestId('admin-notification-count')).toBeNull();
  });

  it('keeps the number it has when the count cannot be read', async () => {
    mocks.count.mockResolvedValue(null);
    render(bell(3));

    await waitFor(() => expect(mocks.count).toHaveBeenCalled());
    expect(screen.getByTestId('admin-notification-count')).toHaveTextContent('3');
  });
});
