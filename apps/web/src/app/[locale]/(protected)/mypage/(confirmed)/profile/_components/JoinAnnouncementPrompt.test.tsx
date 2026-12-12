import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialAuthorProfile } from '@/lib/users/author-profile';

import { JoinAnnouncementPrompt } from './JoinAnnouncementPrompt';

// --- Mocks ---

vi.mock('@/i18n/use-safe-translations');

const mockShowToast = vi.fn();
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const mockDecide = vi.fn();
vi.mock('../../onboarding/_actions/decideJoinAnnouncement', () => ({
  decideJoinAnnouncement: (...args: unknown[]) => mockDecide(...args),
}));

vi.mock('@/app/[locale]/(public)/(home)/_components/MemberJoinedCard', () => ({
  MemberJoinedCardPreview: ({ member }: { member: { username: string } }) => (
    <div data-testid="member-joined-preview">{member.username}</div>
  ),
}));

// --- Helpers ---

const member: SocialAuthorProfile = {
  username: 'alice',
  displayName: 'Alice',
  avatarUrl: null,
  country: 'JP',
  flair: null,
  supporterBadgeShape: null,
  supporterBadgeColor: null,
};

function renderPrompt() {
  const onClose = vi.fn<() => void>();
  const onAnswered = vi.fn<(announced: boolean) => void>();
  render(
    <JoinAnnouncementPrompt
      isOpen
      onClose={onClose}
      onAnswered={onAnswered}
      locale="en"
      member={member}
    />
  );
  return { onClose, onAnswered };
}

// --- Tests ---

describe('JoinAnnouncementPrompt', () => {
  beforeEach(() => {
    mockDecide.mockReset();
    mockShowToast.mockReset();
  });

  it('previews the card and asks with two buttons', () => {
    renderPrompt();

    expect(screen.getByText('title')).toBeInTheDocument();
    expect(screen.getByTestId('member-joined-preview').textContent).toBe('alice');
    expect(screen.getByRole('button', { name: 'post' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'decline' })).toBeInTheDocument();
  });

  it('posts, reports it and stops asking', async () => {
    mockDecide.mockResolvedValue({ success: true, outcome: 'announced' });
    const { onAnswered } = renderPrompt();

    fireEvent.click(screen.getByRole('button', { name: 'post' }));

    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith(true));
    expect(mockDecide).toHaveBeenCalledWith({ announce: true });
    expect(mockShowToast).toHaveBeenCalledWith('postedMessage', 'success');
  });

  it('reports the recorded outcome when another tab answered first', async () => {
    mockDecide.mockResolvedValue({ success: true, outcome: 'announced' });
    const { onAnswered } = renderPrompt();

    fireEvent.click(screen.getByRole('button', { name: 'decline' }));

    // Reported as posted, so the page treats it as a post.
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith(true));
    expect(mockDecide).toHaveBeenCalledWith({ announce: false });
    expect(mockShowToast).toHaveBeenCalledWith('postedMessage', 'success');
  });

  it('declines, reports it and stops asking', async () => {
    mockDecide.mockResolvedValue({ success: true, outcome: 'declined' });
    const { onAnswered } = renderPrompt();

    fireEvent.click(screen.getByRole('button', { name: 'decline' }));

    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith(false));
    expect(mockShowToast).toHaveBeenCalledWith('declinedMessage', 'success');
  });

  it('keeps asking and shows the error when the action fails', async () => {
    mockDecide.mockResolvedValue({ error: 'unexpected_error' });
    const { onAnswered } = renderPrompt();

    fireEvent.click(screen.getByRole('button', { name: 'post' }));

    expect(await screen.findByText('error')).toBeInTheDocument();
    expect(onAnswered).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
  });
});
