import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReportTargetType } from '@/lib/moderation/reports/types';

import type { ReportFormLabels } from './ReportForm';
import { ReportForm } from './ReportForm';

const mockSubmitReport = vi.fn();
vi.mock('../_actions/submitReport', () => ({
  submitReport: (...args: unknown[]) => mockSubmitReport(...args),
}));

const mockRefreshUser = vi.fn();
const reportedTargetKeys = new Set<string>();
vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({
  useAuth: () => ({ refreshUser: mockRefreshUser, reportedTargetKeys }),
}));

const labels: ReportFormLabels = {
  reasonLegend: 'What is the problem?',
  reasons: {
    spam: 'Spam',
    harassment: 'Harassment',
    hate: 'Hate',
    sexual: 'Sexual',
    violence: 'Violence',
    privacy: 'Privacy',
    other: 'Other',
  },
  detailsLabel: 'Details',
  detailsPlaceholder: '',
  submit: 'Send report',
  submitting: 'Sending',
  cancel: 'Cancel',
  success: {
    title: 'Report sent',
    body: 'Thanks',
    hiddenNote: 'Collapsed for you',
    blockPrompt: 'Block @author?',
    blockLink: 'Block this user',
    back: 'Go back',
  },
  errors: {
    detailsRequired: 'Describe it',
    detailsTooLong: 'Too long',
    rateLimited: 'Too many',
    targetNotFound: 'Gone',
    cannotReportOwnContent: 'Own',
    generic: 'Could not send',
  },
};

function renderForm(targetType: ReportTargetType = 'topic_post', blockHref: string | null = null) {
  return render(
    <ReportForm
      locale="en"
      targetType={targetType}
      targetId="t-1"
      returnPath="/en/topics/x"
      blockHref={blockHref}
      labels={labels}
    />
  );
}

async function submitWithReason(reason: string) {
  fireEvent.click(screen.getByLabelText(reason));
  fireEvent.click(screen.getByRole('button', { name: labels.submit }));
}

beforeEach(() => {
  reportedTargetKeys.clear();
  reportedTargetKeys.add('topic_post:t-1');
  mockSubmitReport.mockReset().mockResolvedValue({ success: true, alreadyReported: false });
  mockRefreshUser.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe('ReportForm', () => {
  it('offers all seven reasons in one labelled group', () => {
    renderForm();
    expect(screen.getByRole('group', { name: labels.reasonLegend })).toBeDefined();
    expect(screen.getAllByRole('radio')).toHaveLength(7);
  });

  it('sends the report and refreshes the session so the content collapses', async () => {
    renderForm();
    await submitWithReason('Spam');

    await screen.findByText(labels.success.title);
    expect(mockSubmitReport).toHaveBeenCalledWith('en', {
      targetType: 'topic_post',
      targetId: 't-1',
      reason: 'spam',
      details: '',
    });
    await waitFor(() => expect(mockRefreshUser).toHaveBeenCalled());
    expect(screen.getByText(labels.success.hiddenNote)).toBeDefined();
  });

  it('does not promise collapsing for a profile report', async () => {
    renderForm('user');
    await submitWithReason('Spam');

    await screen.findByText(labels.success.title);
    expect(screen.queryByText(labels.success.hiddenNote)).toBeNull();
  });

  it('does not promise collapsing when a duplicate has already been resolved', async () => {
    reportedTargetKeys.clear();
    mockSubmitReport.mockResolvedValue({ success: true, alreadyReported: true });
    renderForm();
    await submitWithReason('Spam');
    await screen.findByText(labels.success.title);
    expect(screen.queryByText(labels.success.hiddenNote)).toBeNull();
  });

  it('offers to block the author after reporting when the page resolved a block link', async () => {
    renderForm('topic_post', '/en/u/author/block');
    await submitWithReason('Harassment');

    const link = await screen.findByRole('link', { name: labels.success.blockLink });
    expect(link.getAttribute('href')).toBe('/en/u/author/block');
  });

  it('shows the matching sentence for a known error', async () => {
    mockSubmitReport.mockResolvedValue({ error: 'rateLimited' });
    renderForm();
    await submitWithReason('Spam');

    expect(await screen.findByText(labels.errors.rateLimited)).toBeDefined();
    expect(mockRefreshUser).not.toHaveBeenCalled();
  });

  it('shows the generic error for a code it does not know', async () => {
    mockSubmitReport.mockResolvedValue({ error: 'signInRequired' });
    renderForm();
    await submitWithReason('Spam');

    expect(await screen.findByText(labels.errors.generic)).toBeDefined();
  });
});
