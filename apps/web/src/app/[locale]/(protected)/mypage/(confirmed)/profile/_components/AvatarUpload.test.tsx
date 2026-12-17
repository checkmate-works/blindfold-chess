import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AvatarUpload } from './AvatarUpload';

const mockShowToast = vi.fn();
const mockRefreshUser = vi.fn();

vi.mock('@/i18n/use-safe-translations');

// The browser-side conversion (HEIC decode, canvas resize) is not what these
// tests exercise; a file already web-safe passes through it untouched, so the
// mock does the same and the upload request is reached directly.
vi.mock('@/lib/client-images/prepare-image-for-upload', () => ({
  prepareImageForUpload: async (file: File) => ({ ok: true, value: file }),
}));

vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({
  useAuth: () => ({ refreshUser: mockRefreshUser }),
}));

// next/image renders nothing useful under jsdom for a remote `src`; the tests
// only care that an avatar is considered present, which the remove button's
// visibility already expresses.
vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <span data-testid="avatar-image">{alt}</span>,
}));

const AVATAR_URL = 'https://storage.example.com/avatars/u/avatar.webp?t=1';

function selectFile() {
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'me.jpg', { type: 'image/jpeg' });
  fireEvent.change(screen.getByLabelText('avatarUploadLabel'), { target: { files: [file] } });
}

function getRemoveButton() {
  return screen.getByRole('button', { name: 'avatarRemove' });
}

describe('AvatarUpload', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    // jsdom has no object URLs; the optimistic preview only needs a string.
    URL.createObjectURL = () => 'blob:preview';
    URL.revokeObjectURL = () => {};
  });

  it('should not offer removal when there is no avatar', () => {
    render(<AvatarUpload currentAvatarUrl={null} />);

    expect(screen.queryByRole('button', { name: 'avatarRemove' })).not.toBeInTheDocument();
  });

  it('should ask for confirmation before removing rather than deleting on the first click', () => {
    render(<AvatarUpload currentAvatarUrl={AVATAR_URL} />);

    fireEvent.click(getRemoveButton());

    expect(screen.getByText('avatarRemoveConfirmTitle')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('should leave the avatar untouched when the confirmation is cancelled', () => {
    render(<AvatarUpload currentAvatarUrl={AVATAR_URL} />);

    fireEvent.click(getRemoveButton());
    fireEvent.click(screen.getByRole('button', { name: 'avatarRemoveConfirmCancel' }));

    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByTestId('avatar-image')).toBeInTheDocument();
  });

  it('should DELETE the avatar, fall back to the placeholder and refresh the header on confirm', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);

    render(<AvatarUpload currentAvatarUrl={AVATAR_URL} />);

    fireEvent.click(getRemoveButton());
    fireEvent.click(screen.getByRole('button', { name: 'avatarRemoveConfirmOk' }));

    await waitFor(() => {
      expect(screen.queryByTestId('avatar-image')).not.toBeInTheDocument();
    });
    expect(fetch).toHaveBeenCalledWith('/api/profile/avatar', { method: 'DELETE' });
    expect(mockShowToast).toHaveBeenCalledWith('avatarRemoved', 'success');
    // The header reads the avatar from the auth context, not from this page's
    // props, so it would keep showing the deleted picture without this.
    expect(mockRefreshUser).toHaveBeenCalled();
    expect(screen.queryByText('avatarRemoveConfirmTitle')).not.toBeInTheDocument();
  });

  it('should keep the avatar and report the failure inside the dialog when the request fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({}) } as Response);

    render(<AvatarUpload currentAvatarUrl={AVATAR_URL} />);

    fireEvent.click(getRemoveButton());
    fireEvent.click(screen.getByRole('button', { name: 'avatarRemoveConfirmOk' }));

    await waitFor(() => {
      expect(screen.getByText('avatarRemoveFailed')).toBeInTheDocument();
    });
    // The dialog stays open so the message is where the user is looking, and
    // the avatar is still there because nothing was removed.
    expect(screen.getByText('avatarRemoveConfirmTitle')).toBeInTheDocument();
    expect(screen.getByTestId('avatar-image')).toBeInTheDocument();
  });

  describe('when the server-side image check stops the upload', () => {
    it('should ask for a different picture when the check rejects the image', async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: 'image_rejected' }),
      } as Response);

      render(<AvatarUpload currentAvatarUrl={AVATAR_URL} />);
      selectFile();

      await waitFor(() => {
        expect(screen.getByText('avatarRejected')).toBeInTheDocument();
      });
      expect(mockShowToast).not.toHaveBeenCalled();
      expect(mockRefreshUser).not.toHaveBeenCalled();
    });

    it('should suggest retrying later, not a different picture, when the check is unavailable', async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ error: 'check_unavailable' }),
      } as Response);

      render(<AvatarUpload currentAvatarUrl={AVATAR_URL} />);
      selectFile();

      await waitFor(() => {
        expect(screen.getByText('avatarCheckUnavailable')).toBeInTheDocument();
      });
      expect(screen.queryByText('avatarRejected')).not.toBeInTheDocument();
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });
});
