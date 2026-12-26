// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EditRequestItem } from './EditRequestItem';

const state = vi.hoisted(() => ({ reported: new Set<string>() }));

vi.mock('@/i18n/routing', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: () => (key: string) => key,
}));
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({
  useAuth: () => ({ reportedTargetKeys: state.reported }),
}));
vi.mock('@/app/[locale]/_hooks/use-current-path-as-next', () => ({
  useCurrentPathAsNext: () => '/en/chunks/fork/edit-requests',
}));
vi.mock('@/app/[locale]/_components/UserAvatar', () => ({ UserAvatar: () => null }));
vi.mock('@/app/[locale]/_components/ActionsMenu', () => ({
  ActionsMenu: ({ items }: { items: { key: string; label: string; href: string }[] }) =>
    items.map((item) => (
      <a key={item.key} href={item.href}>
        {item.label}
      </a>
    )),
}));
vi.mock('../_actions/acceptEditRequest', () => ({ acceptEditRequest: vi.fn() }));
vi.mock('../_actions/rejectEditRequest', () => ({ rejectEditRequest: vi.fn() }));
vi.mock('../_actions/withdrawEditRequest', () => ({ withdrawEditRequest: vi.fn() }));

const ID = '00000000-0000-4000-8000-0000000000e1';

function renderItem(viewer: { owner?: boolean; proposer?: boolean } = {}) {
  render(
    <EditRequestItem
      requestId={ID}
      status="pending"
      createdAt={new Date('2026-01-01T00:00:00Z')}
      proposer={null}
      proposerId="p1"
      proposedTitle="A better name"
      proposedDescription={null}
      currentTitle="Fork"
      currentDescription={null}
      comment="Because"
      viewerIsOwner={viewer.owner ?? false}
      viewerIsProposer={viewer.proposer ?? false}
      referenceCount={0}
      locale="en"
    />
  );
}

beforeEach(() => {
  state.reported = new Set();
});
afterEach(cleanup);

describe('EditRequestItem', () => {
  it("links another member's suggestion to a report on the suggestion itself", () => {
    renderItem();

    const href = screen.getByRole('link', { name: 'report' }).getAttribute('href');
    const url = new URL(href ?? '', 'https://example.test');
    expect(url.pathname).toBe('/en/report');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      type: 'chunk_edit_request',
      id: ID,
      next: '/en/chunks/fork/edit-requests',
    });
  });

  it('offers the proposer no report on their own suggestion', () => {
    renderItem({ proposer: true });
    expect(screen.queryByRole('link', { name: 'report' })).toBeNull();
  });

  it("folds a reported suggestion's text away, leaving the owner able to reject it", () => {
    state.reported = new Set([`chunk_edit_request:${ID}`]);
    renderItem({ owner: true });

    expect(screen.queryByText('A better name')).toBeNull();
    expect(screen.queryByText('Because')).toBeNull();
    expect(screen.getByText('reportedNotice')).toBeDefined();
    expect(screen.getByRole('button', { name: 'actions.reject' })).toBeDefined();
  });
});
