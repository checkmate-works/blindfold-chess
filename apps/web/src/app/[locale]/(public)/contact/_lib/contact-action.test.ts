import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockSend, mockNotifyAdmins, mockCaptureError, mockGuard, db } = vi.hoisted(() => ({
  mockSend: vi.fn(),
  mockNotifyAdmins: vi.fn(),
  mockCaptureError: vi.fn(),
  mockGuard: vi.fn(),
  db: {},
}));

vi.mock('resend', () => ({
  Resend: vi.fn(function Resend() {
    return { emails: { send: mockSend } };
  }),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins: mockNotifyAdmins }));
vi.mock('@/lib/security/rate-limit-ip', () => ({ guardByIpRateLimit: mockGuard }));
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: mockCaptureError }));
vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: () => ({ success: false, error: 'failed' }),
}));

const { submitContactForm } = await import('./contact-action');

const MESSAGE = {
  name: 'Sender',
  email: 'sender@example.com',
  subject: 'A question',
  message: 'How do I change my username?',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockGuard.mockResolvedValue(null);
  mockSend.mockResolvedValue({ data: { id: 'email' }, error: null });
  mockNotifyAdmins.mockResolvedValue(true);
});

describe('submitContactForm', () => {
  it('notifies the admins of a delivered message, with nothing of the message in it', async () => {
    await expect(submitContactForm(MESSAGE)).resolves.toEqual({ success: true });

    expect(mockNotifyAdmins).toHaveBeenCalledExactlyOnceWith(db, { kind: 'contact_message' });
  });

  it('notifies nobody when the message was not delivered', async () => {
    mockSend.mockResolvedValue({ data: null, error: { message: 'refused' } });

    await expect(submitContactForm(MESSAGE)).resolves.toMatchObject({ success: false });

    expect(mockNotifyAdmins).not.toHaveBeenCalled();
  });

  it('still tells the sender it was sent when only the notification fails', async () => {
    mockNotifyAdmins.mockRejectedValue(new Error('insert failed'));

    await expect(submitContactForm(MESSAGE)).resolves.toEqual({ success: true });

    expect(mockCaptureError).toHaveBeenCalledOnce();
  });
});
