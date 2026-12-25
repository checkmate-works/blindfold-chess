import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AnnouncementPreviewForm } from './AnnouncementPreviewForm';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

const mockUpdateAnnouncement = vi.fn();

vi.mock('../_actions/updateAnnouncement', () => ({
  updateAnnouncement: (...args: unknown[]) => mockUpdateAnnouncement(...args),
}));

const testId = 'ann-00000000-0000-0000-0000-000000000001';

const SEND_LABEL = "Show as unread in members' notifications";
const SEND_HINT = 'Every current member gets an unread mark.';
const ALREADY_SENT = 'Already shown as unread to members';

const defaultLabels = {
  status: 'Status',
  visibility: 'Visibility',
  pinnedAt: 'Pinned At',
  publishedAt: 'Published At',
  save: 'Save',
  saving: 'Saving...',
  backToEdit: 'Back to Edit',
  draft: 'Draft',
  published: 'Published',
  public: 'Public',
  members: 'Members',
  showAsBanner: 'Show as top banner',
  showAsBannerHint:
    'Displays this announcement in the site-wide top banner for a few days after publishing.',
  sendNotification: SEND_LABEL,
  sendNotificationHint: SEND_HINT,
  notificationAlreadySent: ALREADY_SENT,
};

const defaultValues = {
  status: 'draft',
  visibility: 'public',
  showAsBanner: false,
  pinnedAt: '',
  publishedAt: '',
};

const publishedValues = {
  ...defaultValues,
  status: 'published',
  publishedAt: '2024-06-15T14:00',
};

const announcementData = {
  slug: 'test-announcement',
  title: 'Test Announcement',
  content: '# Hello\nThis is a test.',
  locale: 'en',
};

describe('AnnouncementPreviewForm', () => {
  it('should render Status and Visibility as radio buttons', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByRole('radio', { name: 'Draft' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Published' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Public' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Members' })).toBeInTheDocument();
  });

  it('should render Pinned At field', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByLabelText('Pinned At')).toBeInTheDocument();
  });

  it('should not show Published At when status is draft', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.queryByLabelText('Published At')).not.toBeInTheDocument();
  });

  it('should show Published At when status is published', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={{ ...defaultValues, status: 'published', publishedAt: '2024-06-15T14:00' }}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByLabelText('Published At')).toBeInTheDocument();
    expect(screen.getByLabelText('Published At')).toHaveValue('2024-06-15T14:00');
  });

  it('should show Published At when switching status from draft to published', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.queryByLabelText('Published At')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

    expect(screen.getByLabelText('Published At')).toBeInTheDocument();
  });

  it('should render Save and Back to Edit buttons', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to Edit' })).toBeInTheDocument();
  });

  it('should populate form with default values', () => {
    const values = {
      status: 'published',
      visibility: 'members_only',
      showAsBanner: false,
      pinnedAt: '2024-06-15T12:00',
      publishedAt: '2024-06-15T14:00',
    };

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={values}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByRole('radio', { name: 'Published' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Members' })).toBeChecked();
    expect(screen.getByLabelText('Pinned At')).toHaveValue('2024-06-15T12:00');
    expect(screen.getByLabelText('Published At')).toHaveValue('2024-06-15T14:00');
  });

  it('should call updateAnnouncement with form data and navigate to list on Save', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(testId, {
      ...announcementData,
      status: 'draft',
      visibility: 'public',
      showAsBanner: false,
      pinnedAt: null,
      publishedAt: null,
      sendNotification: false,
    });
    expect(mockPush).toHaveBeenCalledWith('/admin/announcements');
  });

  it('should submit changed status and visibility values', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Members' }));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(testId, {
      ...announcementData,
      status: 'published',
      visibility: 'members_only',
      // members_only can never show a banner, so the flag is forced off.
      showAsBanner: false,
      pinnedAt: null,
      // Auto-filled with current datetime when status flips to Published.
      publishedAt: expect.any(String),
      // On by default when the save publishes for the first time.
      sendNotification: true,
    });
  });

  it('should display error message when updateAnnouncement returns an error', async () => {
    mockUpdateAnnouncement.mockResolvedValue({
      error: 'Published date is required when status is published',
    });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(
      screen.getByText('Published date is required when status is published')
    ).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('should navigate to edit page on Back to Edit', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back to Edit' }));

    expect(mockPush).toHaveBeenCalledWith(`/admin/announcements/${testId}/edit`);
    expect(mockUpdateAnnouncement).not.toHaveBeenCalled();
  });

  it('should convert empty pinnedAt and publishedAt to null on submit', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={{ ...defaultValues, pinnedAt: '', publishedAt: '' }}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(
      testId,
      expect.objectContaining({
        pinnedAt: null,
        publishedAt: null,
      })
    );
  });

  // Notification checkbox tests

  it('should not show notification checkbox when status is draft', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.queryByText(SEND_LABEL)).not.toBeInTheDocument();
  });

  it('should offer the checkbox unchecked on a published announcement that was never sent, and not send when it is left alone', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={publishedValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByLabelText(SEND_LABEL)).not.toBeChecked();
    expect(screen.getByText(SEND_HINT)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(
      testId,
      expect.objectContaining({ status: 'published', sendNotification: false })
    );
  });

  it('should send for a published announcement when the checkbox is turned on', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={publishedValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByLabelText(SEND_LABEL)).not.toBeChecked();
    fireEvent.click(screen.getByLabelText(SEND_LABEL));
    expect(screen.getByLabelText(SEND_LABEL)).toBeChecked();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(
      testId,
      expect.objectContaining({ status: 'published', sendNotification: true })
    );
  });

  it('should show the checkbox checked, with its hint, when switching from draft to published', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

    expect(screen.getByText(SEND_LABEL)).toBeInTheDocument();
    expect(screen.getByLabelText(SEND_LABEL)).toBeChecked();
    expect(screen.getByText(SEND_HINT)).toBeInTheDocument();
  });

  it('should show a note instead of the checkbox when it was already sent', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={true}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

    expect(screen.getByText(ALREADY_SENT)).toBeInTheDocument();
    expect(screen.queryByLabelText(SEND_LABEL)).not.toBeInTheDocument();
  });

  it('should send on the first publish when the checkbox is left as it is', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    expect(screen.getByLabelText(SEND_LABEL)).toBeChecked();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(testId, {
      ...announcementData,
      status: 'published',
      visibility: 'public',
      showAsBanner: false,
      pinnedAt: null,
      publishedAt: expect.any(String),
      sendNotification: true,
    });
  });

  it('should not send on the first publish when the checkbox is turned off', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    fireEvent.click(screen.getByLabelText(SEND_LABEL));
    expect(screen.getByLabelText(SEND_LABEL)).not.toBeChecked();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(testId, {
      ...announcementData,
      status: 'published',
      visibility: 'public',
      showAsBanner: false,
      pinnedAt: null,
      publishedAt: expect.any(String),
      sendNotification: false,
    });
  });

  it('should send sendNotification=false when notificationSent is true even if publishing', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={true}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(testId, {
      ...announcementData,
      status: 'published',
      visibility: 'public',
      showAsBanner: false,
      pinnedAt: null,
      publishedAt: expect.any(String),
      sendNotification: false,
    });
  });

  it('should hide notification checkbox when switching back to draft', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    expect(screen.getByText(SEND_LABEL)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Draft' }));
    expect(screen.queryByText(SEND_LABEL)).not.toBeInTheDocument();
  });

  it('should send when the checkbox is turned off and on again before saving', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    fireEvent.click(screen.getByLabelText(SEND_LABEL));
    expect(screen.getByLabelText(SEND_LABEL)).not.toBeChecked();

    fireEvent.click(screen.getByLabelText(SEND_LABEL));
    expect(screen.getByLabelText(SEND_LABEL)).toBeChecked();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(
      testId,
      expect.objectContaining({ status: 'published', sendNotification: true })
    );
  });

  it('should keep the checkbox as the admin left it when the status goes back to draft and to published again', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    fireEvent.click(screen.getByLabelText(SEND_LABEL));
    expect(screen.getByLabelText(SEND_LABEL)).not.toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: 'Draft' }));
    expect(screen.queryByLabelText(SEND_LABEL)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    expect(screen.getByLabelText(SEND_LABEL)).not.toBeChecked();
  });

  it('should show the note and not send when a published announcement was already sent', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={publishedValues}
        notificationSent={true}
        labels={defaultLabels}
      />
    );

    expect(screen.getByText(ALREADY_SENT)).toBeInTheDocument();
    expect(screen.queryByLabelText(SEND_LABEL)).not.toBeInTheDocument();
    expect(screen.queryByText(SEND_HINT)).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(
      testId,
      expect.objectContaining({ status: 'published', sendNotification: false })
    );
  });

  // --- Auto-fill publishedAt when status flips to Published ---

  it('should auto-fill publishedAt with the current datetime when Published is selected and publishedAt is empty', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T10:30:00'));

    try {
      render(
        <AnnouncementPreviewForm
          id={testId}
          announcementData={announcementData}
          defaultValues={defaultValues}
          notificationSent={false}
          labels={defaultLabels}
        />
      );

      // publishedAt field is hidden until Published is selected; the underlying
      // state still starts empty (defaultValues.publishedAt = '').
      fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

      const publishedAtInput = screen.getByLabelText('Published At') as HTMLInputElement;
      expect(publishedAtInput.value).toBe('2026-06-15T10:30');
    } finally {
      vi.useRealTimers();
    }
  });

  it('should NOT overwrite publishedAt when Published is selected and publishedAt is already set', () => {
    const preFilledDefaults = {
      ...defaultValues,
      publishedAt: '2024-01-15T08:00',
    };

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={preFilledDefaults}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

    const publishedAtInput = screen.getByLabelText('Published At') as HTMLInputElement;
    expect(publishedAtInput.value).toBe('2024-01-15T08:00');
  });

  it('should NOT touch publishedAt when Draft is re-selected', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T10:30:00'));

    try {
      render(
        <AnnouncementPreviewForm
          id={testId}
          announcementData={announcementData}
          defaultValues={defaultValues}
          notificationSent={false}
          labels={defaultLabels}
        />
      );

      fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Draft' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

      // The first Published selection filled in publishedAt with the current
      // datetime; flipping back to Draft and then Published again must not
      // re-stamp the value (it's no longer empty).
      const publishedAtInput = screen.getByLabelText('Published At') as HTMLInputElement;
      expect(publishedAtInput.value).toBe('2026-06-15T10:30');
    } finally {
      vi.useRealTimers();
    }
  });

  // --- show-as-banner opt-in toggle ---

  it('should not show the banner toggle while status is draft', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.queryByText('Show as top banner')).not.toBeInTheDocument();
  });

  it('should show the banner toggle when status is published and visibility is public', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));

    expect(screen.getByText('Show as top banner')).toBeInTheDocument();
  });

  it('should hide the banner toggle when visibility is members_only even if published', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Members' }));

    expect(screen.queryByText('Show as top banner')).not.toBeInTheDocument();
  });

  it('should submit showAsBanner=true when the toggle is checked', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    fireEvent.click(screen.getByLabelText('Show as top banner'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(
      testId,
      expect.objectContaining({ showAsBanner: true })
    );
  });

  it('should force showAsBanner=false when switching to members_only after checking it', async () => {
    mockUpdateAnnouncement.mockResolvedValue({ success: true, id: testId });

    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={defaultValues}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Published' }));
    fireEvent.click(screen.getByLabelText('Show as top banner'));
    fireEvent.click(screen.getByRole('radio', { name: 'Members' }));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(mockUpdateAnnouncement).toHaveBeenCalledWith(
      testId,
      expect.objectContaining({ showAsBanner: false })
    );
  });

  it('should reflect an existing showAsBanner=true default as checked', () => {
    render(
      <AnnouncementPreviewForm
        id={testId}
        announcementData={announcementData}
        defaultValues={{ ...defaultValues, status: 'published', showAsBanner: true }}
        notificationSent={false}
        labels={defaultLabels}
      />
    );

    expect(screen.getByLabelText('Show as top banner')).toBeChecked();
  });
});
