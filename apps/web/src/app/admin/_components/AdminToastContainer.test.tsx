import { useEffect } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider, useToast } from '@/app/[locale]/_contexts/ToastContext';

import { AdminToastContainer } from './AdminToastContainer';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

function ShowOnMount({ href }: { href?: string }) {
  const { showToast } = useToast();
  useEffect(() => {
    showToast('Announcement updated', 'success', href ? { href } : undefined);
  }, [showToast, href]);
  return null;
}

// The admin layout renders no NextIntlClientProvider, and neither does this
// test: a toast there must draw and navigate without one.
describe('AdminToastContainer', () => {
  it('draws a toast outside any intl provider', () => {
    render(
      <ToastProvider>
        <ShowOnMount />
        <AdminToastContainer />
      </ToastProvider>
    );

    expect(screen.getByText('Announcement updated')).toBeInTheDocument();
  });

  it('opens a link toast with the plain Next.js router', () => {
    render(
      <ToastProvider>
        <ShowOnMount href="/admin/announcements" />
        <AdminToastContainer />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('link'));

    expect(mockPush).toHaveBeenCalledWith('/admin/announcements');
  });
});
