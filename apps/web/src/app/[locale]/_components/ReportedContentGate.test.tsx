import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReportedContentGate } from './ReportedContentGate';

let reportedTargetKeys: ReadonlySet<string> = new Set();
vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({
  useAuth: () => ({ reportedTargetKeys }),
}));

afterEach(() => {
  cleanup();
  reportedTargetKeys = new Set();
});

const labels = { notice: 'You reported this.', show: 'Show' };

function renderGate() {
  return render(
    <ReportedContentGate targetType="topic_post" targetId="post-1" labels={labels}>
      <p>offending text</p>
    </ReportedContentGate>
  );
}

describe('ReportedContentGate', () => {
  it('shows the content when the viewer has no open report on it', () => {
    reportedTargetKeys = new Set(['topic_post:other', 'game_comment:post-1']);
    renderGate();

    expect(screen.getByText('offending text')).toBeDefined();
    expect(screen.queryByText(labels.notice)).toBeNull();
  });

  it('collapses the content the viewer reported while the report is open', () => {
    reportedTargetKeys = new Set(['topic_post:post-1']);
    renderGate();

    expect(screen.queryByText('offending text')).toBeNull();
    expect(screen.getByText(labels.notice)).toBeDefined();
  });

  it('shows the reported content again once the viewer asks to see it', () => {
    reportedTargetKeys = new Set(['topic_post:post-1']);
    renderGate();

    fireEvent.click(screen.getByRole('button', { name: labels.show }));
    expect(screen.getByText('offending text')).toBeDefined();
    expect(screen.queryByText(labels.notice)).toBeNull();
  });
});
