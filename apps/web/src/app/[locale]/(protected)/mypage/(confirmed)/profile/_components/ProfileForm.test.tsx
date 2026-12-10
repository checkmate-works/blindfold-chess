import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Profile } from '@/lib/db';
import type { SocialAuthorProfile } from '@/lib/users/author-profile';

import { ProfileForm } from './ProfileForm';

// --- Mocks ---

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: mockPush }),
}));

const mockUpdateProfile = vi.fn();
vi.mock('../_actions/updateProfile', () => ({
  updateProfile: (...args: unknown[]) => mockUpdateProfile(...args),
}));

// The avatar control saves on its own; the stub exposes the callback.
vi.mock('./AvatarUpload', () => ({
  AvatarUpload: ({ onAvatarChange }: { onAvatarChange?: (url: string | null) => void }) => (
    <button type="button" onClick={() => onAvatarChange?.('https://cdn/new.png')}>
      upload-avatar
    </button>
  ),
}));

vi.mock('./FlairPicker', () => ({ FlairPicker: () => null }));
vi.mock('@/app/_components/CountrySelect', () => ({ CountrySelect: () => null }));

// The dialog stub shows whether it is open and the card it would post.
vi.mock('./JoinAnnouncementPrompt', () => ({
  JoinAnnouncementPrompt: ({
    isOpen,
    onClose,
    onAnswered,
    member,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onAnswered: (announced: boolean) => void;
    member: SocialAuthorProfile;
  }) =>
    isOpen ? (
      <div data-testid="announcement-prompt">
        <span data-testid="prompt-name">{member.displayName}</span>
        <span data-testid="prompt-avatar">{member.avatarUrl ?? '(none)'}</span>
        <button type="button" onClick={onClose}>
          close-prompt
        </button>
        <button type="button" onClick={() => onAnswered(true)}>
          answer-post
        </button>
        <button type="button" onClick={() => onAnswered(false)}>
          answer-decline
        </button>
      </div>
    ) : null,
}));

// --- Helpers ---

const profile = {
  id: 'u1',
  username: 'alice',
  displayName: 'Alice',
  avatarUrl: null,
  bio: null,
  country: 'JP',
  flair: null,
  fideId: null,
  chesscomUsername: null,
  lichessUsername: null,
  xUsername: null,
  instagramUsername: null,
  youtubeHandle: null,
} as unknown as Profile;

function renderForm(askJoinAnnouncement: boolean) {
  render(<ProfileForm locale="en" profile={profile} askJoinAnnouncement={askJoinAnnouncement} />);
}

const displayNameInput = () => screen.getByLabelText(/displayNameLabel/) as HTMLInputElement;
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'submit' }));
const prompt = () => screen.queryByTestId('announcement-prompt');

async function saveDisplayName(value: string) {
  fireEvent.change(displayNameInput(), { target: { value } });
  submit();
  await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalled());
}

// --- Tests ---

describe('ProfileForm — arrival announcement asked again', () => {
  beforeEach(() => {
    mockUpdateProfile.mockReset();
    mockUpdateProfile.mockResolvedValue({ success: true });
    mockPush.mockReset();
  });

  it('asks after a save that changed a field, previewing the saved name', async () => {
    renderForm(true);

    await saveDisplayName('Alice B');

    await waitFor(() => expect(prompt()).toBeInTheDocument());
    expect(screen.getByTestId('prompt-name').textContent).toBe('Alice B');
  });

  it('does not ask after a save that changed nothing', async () => {
    renderForm(true);

    submit();
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalled());

    expect(prompt()).toBeNull();
  });

  it('does not ask when the save fails', async () => {
    mockUpdateProfile.mockResolvedValue({ error: 'unexpected_error' });
    renderForm(true);

    await saveDisplayName('Alice B');

    expect(prompt()).toBeNull();
  });

  it('asks after an avatar change, previewing the new avatar', () => {
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'upload-avatar' }));

    expect(prompt()).toBeInTheDocument();
    expect(screen.getByTestId('prompt-avatar').textContent).toBe('https://cdn/new.png');
  });

  it('asks at most once per visit', async () => {
    renderForm(true);

    await saveDisplayName('Alice B');
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'close-prompt' }));

    mockUpdateProfile.mockClear();
    await saveDisplayName('Alice C');
    expect(prompt()).toBeNull();
  });

  it('goes to the home timeline after posting', async () => {
    renderForm(true);

    await saveDisplayName('Alice B');
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'answer-post' }));

    expect(mockPush).toHaveBeenCalledWith('/en');
    expect(prompt()).toBeNull();
  });

  it('stays on the page after declining', async () => {
    renderForm(true);

    await saveDisplayName('Alice B');
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'answer-decline' }));

    expect(mockPush).not.toHaveBeenCalled();
    expect(prompt()).toBeNull();
  });

  it('stays on the page after posting when the form holds unsaved edits', () => {
    renderForm(true);

    // Typed but not saved, then the avatar change opens the dialog.
    fireEvent.change(displayNameInput(), { target: { value: 'Alice (draft)' } });
    fireEvent.click(screen.getByRole('button', { name: 'upload-avatar' }));
    fireEvent.click(screen.getByRole('button', { name: 'answer-post' }));

    expect(mockPush).not.toHaveBeenCalled();
    expect(displayNameInput().value).toBe('Alice (draft)');
  });

  it('goes to the timeline after posting from an avatar change with nothing unsaved', () => {
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'upload-avatar' }));
    fireEvent.click(screen.getByRole('button', { name: 'answer-post' }));

    expect(mockPush).toHaveBeenCalledWith('/en');
  });

  it('never asks when the question is not open for this member', async () => {
    renderForm(false);

    await saveDisplayName('Alice B');
    fireEvent.click(screen.getByRole('button', { name: 'upload-avatar' }));

    expect(prompt()).toBeNull();
  });
});
