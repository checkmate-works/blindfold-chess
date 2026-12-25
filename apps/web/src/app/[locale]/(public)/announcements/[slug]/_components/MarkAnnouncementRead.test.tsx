import { NOTIFICATIONS_READ_EVENT } from '@/config';
import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkAnnouncementRead } from './MarkAnnouncementRead';

const markAnnouncementAsRead = vi.fn<(slug: string) => Promise<void>>();
vi.mock('../_actions/markAnnouncementRead', () => ({
  markAnnouncementAsRead: (slug: string) => markAnnouncementAsRead(slug),
}));

// One object for every call, as the real hook returns.
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const onRead = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  window.addEventListener(NOTIFICATIONS_READ_EVENT, onRead);
});
afterEach(() => window.removeEventListener(NOTIFICATIONS_READ_EVENT, onRead));

describe('MarkAnnouncementRead', () => {
  it('marks the announcement read once, then updates the bell and the cached pages', async () => {
    markAnnouncementAsRead.mockResolvedValue(undefined);

    const { container, rerender } = render(<MarkAnnouncementRead slug="notice" />);
    rerender(<MarkAnnouncementRead slug="notice" />);

    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(markAnnouncementAsRead.mock.calls).toEqual([['notice']]);
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it('leaves the bell and the pages alone when the call fails', async () => {
    const failed = Promise.reject(new Error('offline'));
    markAnnouncementAsRead.mockReturnValue(failed);

    render(<MarkAnnouncementRead slug="notice" />);
    await failed.catch(() => {});
    await Promise.resolve();

    expect(markAnnouncementAsRead).toHaveBeenCalledTimes(1);
    expect(onRead).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
