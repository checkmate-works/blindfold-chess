import { type ReactNode, createElement } from 'react';

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PositionDraftSync } from '../../_hooks/use-position-draft-sync';
import { PositionDraftSaveBar } from './PositionDraftSaveBar';

vi.mock('@/i18n/use-safe-translations');
vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement('a', { href }, children),
}));
vi.mock('@/app/[locale]/_components/ConfirmationModal');

function makeSync(overrides: Partial<PositionDraftSync> = {}): PositionDraftSync {
  return {
    link: null,
    status: 'idle',
    errorCode: null,
    isDirty: false,
    unsavedAtRisk: false,
    flush: vi.fn().mockResolvedValue(true),
    remove: vi.fn().mockResolvedValue(true),
    markUntouched: vi.fn(),
    forgetPublished: vi.fn(),
    conflict: null,
    pendingNew: null,
    ...overrides,
  };
}

describe('PositionDraftSaveBar', () => {
  it('says nothing and offers no save button before there is a draft', () => {
    render(<PositionDraftSaveBar sync={makeSync()} listHref="/mypage/drafts" canDelete />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/^status/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it.each([
    ['saving', 'statusSaving'],
    ['saved', 'statusSaved'],
    ['pendingLocal', 'statusPendingLocal'],
  ] as const)('says where the draft stands: %s', (status, text) => {
    render(
      <PositionDraftSaveBar
        sync={makeSync({ status, link: { draftId: 'd1', revision: 2 } })}
        listHref="/mypage/drafts"
        canDelete
      />
    );

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'deleteDraft' })).toBeInTheDocument();
  });

  it('offers no deletion on a step that is not to have it', () => {
    render(
      <PositionDraftSaveBar
        sync={makeSync({ status: 'saved', link: { draftId: 'd1', revision: 2 } })}
        listHref="/mypage/drafts"
        canDelete={false}
      />
    );

    expect(screen.getByText('statusSaved')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('does not call a newer change saved before it is sent', () => {
    render(
      <PositionDraftSaveBar
        sync={makeSync({ status: 'saved', link: { draftId: 'd1', revision: 2 }, isDirty: true })}
        listHref="/mypage/drafts"
        canDelete
      />
    );

    expect(screen.queryByText('statusSaved')).not.toBeInTheDocument();
  });

  it('links to the drafts list when it is full', () => {
    render(
      <PositionDraftSaveBar
        sync={makeSync({ status: 'error', errorCode: 'draftLimitReached' })}
        listHref="/mypage/drafts"
        canDelete
      />
    );

    expect(screen.getByText('limitReached')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'listLink' })).toHaveAttribute(
      'href',
      '/mypage/drafts'
    );
  });

  it('keeps errors in the status line', () => {
    render(
      <PositionDraftSaveBar
        sync={makeSync({ status: 'error', errorCode: 'rateLimited' })}
        listHref="/mypage/drafts"
        canDelete
      />
    );

    expect(screen.getByText('errors.rateLimited')).toBeInTheDocument();
  });
});
