import { renderWithIntl } from '@/i18n/__test-support__/render-with-intl';
import jaMessages from '@/messages/ja.json';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { LeaderboardRow } from '../_lib/types';
import { LeaderboardTable } from './LeaderboardTable';

const { mockRefresh, mockBlockPlayer, mockUnblockPlayer } = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockBlockPlayer: vi.fn(),
  mockUnblockPlayer: vi.fn(),
}));

vi.mock('@/i18n/routing', async () => ({
  ...(await vi.importActual<object>('@/i18n/__mocks__/routing')),
  useRouter: () => ({ refresh: mockRefresh }),
}));

vi.mock('../_actions/blockPlayer', () => ({
  blockPlayer: mockBlockPlayer,
  unblockPlayer: mockUnblockPlayer,
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('next/image', () => ({ default: () => null }));

const PRIVACY_HREF = '/preferences?tab=privacy';
const RETURN_PATH = '/ja/leaderboard/score/weekly/coordinate-quiz/white?page=2';

function createRow(overrides: Partial<LeaderboardRow> = {}): LeaderboardRow {
  return {
    rank: 1,
    userId: 'user-1',
    username: 'alice',
    displayName: null,
    avatarUrl: null,
    country: null,
    flair: null,
    score: 100,
    incorrectAnswers: 0,
    timeTaken: 60,
    ...overrides,
  };
}

/**
 * Renders through the REAL client i18n path, so a footer whose message key is
 * missing from the catalog fails here rather than shipping a raw key.
 */
function renderWithJaIntl(ui: React.ReactElement) {
  return renderWithIntl(ui, { locale: 'ja' });
}

function privacyLink() {
  return screen.queryAllByRole('link').find((link) => link.getAttribute('href') === PRIVACY_HREF);
}

describe('LeaderboardTable own row and privacy link', () => {
  const rows = [createRow(), createRow({ rank: 2, userId: 'user-2', username: 'bob' })];

  it('puts the own row of a viewer named inside the ranking first, with the opt-out', () => {
    renderWithJaIntl(
      <LeaderboardTable
        rows={rows}
        currentUserId="user-2"
        currentUserRank={null}
        locale="ja"
        returnPath={RETURN_PATH}
      />
    );

    const ownTable = screen.getByRole('table', { name: jaMessages.leaderboard.yourRow });
    expect(ownTable).toHaveTextContent('bob');
    expect(ownTable).not.toHaveTextContent('alice');
    expect(privacyLink()).toHaveTextContent(jaMessages.leaderboard.optOutLink);
  });

  it('puts the own row of a viewer ranked on another page first, with the opt-out', () => {
    renderWithJaIntl(
      <LeaderboardTable
        rows={rows}
        currentUserId="user-9"
        currentUserRank={createRow({ rank: 42, userId: 'user-9', username: 'carol' })}
        locale="ja"
        returnPath={RETURN_PATH}
      />
    );

    expect(screen.getByRole('table', { name: jaMessages.leaderboard.yourRow })).toHaveTextContent(
      'carol'
    );
    expect(privacyLink()).toHaveTextContent(jaMessages.leaderboard.optOutLink);
  });

  it('explains the absent rank instead of re-offering the opt-out to a hidden viewer', () => {
    renderWithJaIntl(
      <LeaderboardTable
        rows={rows}
        currentUserId="user-9"
        currentUserRank={null}
        locale="ja"
        returnPath={RETURN_PATH}
        viewerHidden
      />
    );

    expect(privacyLink()).toHaveTextContent(jaMessages.leaderboard.hiddenNotice);
  });

  it('stays silent for a viewer who is not on this leaderboard', () => {
    renderWithJaIntl(
      <LeaderboardTable
        rows={rows}
        currentUserId="user-9"
        currentUserRank={null}
        locale="ja"
        returnPath={RETURN_PATH}
      />
    );

    expect(privacyLink()).toBeUndefined();
    expect(screen.queryByText(jaMessages.leaderboard.yourRow)).toBeNull();
  });

  it('stays silent for a signed-out viewer', () => {
    renderWithJaIntl(
      <LeaderboardTable
        rows={rows}
        currentUserId={null}
        currentUserRank={null}
        locale="ja"
        returnPath={RETURN_PATH}
      />
    );

    expect(privacyLink()).toBeUndefined();
  });

  it('writes the wrong answers and the time under each name', () => {
    renderWithJaIntl(
      <LeaderboardTable
        rows={[createRow({ incorrectAnswers: 3, timeTaken: 75 })]}
        currentUserId={null}
        currentUserRank={null}
        locale="ja"
        returnPath={RETURN_PATH}
      />
    );

    expect(screen.getByText('3 問ミス · 1:15')).toBeInTheDocument();
  });
});

describe('LeaderboardTable report and block', () => {
  const rows = [
    createRow({ userId: 'user-1', username: 'alice' }),
    createRow({ rank: 2, userId: 'user-2', username: 'bob' }),
    createRow({ rank: 3, userId: 'user-3', username: null }),
  ];
  const pa = jaMessages.leaderboard.playerActions;

  function renderAs(currentUserId: string | null) {
    renderWithJaIntl(
      <LeaderboardTable
        rows={rows}
        currentUserId={currentUserId}
        currentUserRank={null}
        locale="ja"
        returnPath={RETURN_PATH}
      />
    );
  }

  it("gives another named member's row a ⋯, and none to the own or an anonymous row", () => {
    renderAs('user-2');

    expect(screen.getByTestId('leaderboard-actions-user-1')).toHaveAccessibleName(
      pa.open.replace('{name}', 'alice')
    );
    expect(screen.queryByTestId('leaderboard-actions-user-2')).toBeNull();
    expect(screen.queryByTestId('leaderboard-actions-user-3')).toBeNull();
  });

  it('shows no ⋯ to a signed-out visitor', () => {
    renderAs(null);

    expect(screen.queryByTestId('leaderboard-actions-user-1')).toBeNull();
  });

  it('links Report to the report page for the member, returning here', () => {
    renderAs('user-2');
    fireEvent.click(screen.getByTestId('leaderboard-actions-user-1'));

    const href = screen.getByRole('link', { name: pa.report }).getAttribute('href') ?? '';
    const url = new URL(href, 'https://example.test');
    expect(url.pathname).toBe('/ja/report');
    expect(url.searchParams.get('type')).toBe('user');
    expect(url.searchParams.get('id')).toBe('user-1');
    expect(url.searchParams.get('next')).toBe(RETURN_PATH);
  });

  it('blocks at once, says so with Undo, and Undo unblocks', async () => {
    mockBlockPlayer.mockResolvedValue({ success: true });
    mockUnblockPlayer.mockResolvedValue({ success: true });
    renderAs('user-2');
    fireEvent.click(screen.getByTestId('leaderboard-actions-user-1'));

    fireEvent.click(screen.getByTestId('leaderboard-block'));
    expect(await screen.findByRole('status')).toHaveTextContent(
      pa.blocked.replace('{name}', 'alice')
    );
    expect(mockBlockPlayer).toHaveBeenCalledWith('user-1');
    expect(mockRefresh).toHaveBeenCalledTimes(1);

    // "Blocked" renders one commit before the block's transition ends, and Undo
    // stays disabled until it does: a click in between is silently dropped.
    await waitFor(() => expect(screen.getByTestId('leaderboard-unblock')).toBeEnabled());
    fireEvent.click(screen.getByTestId('leaderboard-unblock'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mockUnblockPlayer).toHaveBeenCalledWith('user-1');
    expect(mockRefresh).toHaveBeenCalledTimes(2);
  });

  it('shows the failure in the dialog and stays on the two actions', async () => {
    mockBlockPlayer.mockResolvedValue({ error: 'userNotFound' });
    renderAs('user-2');
    fireEvent.click(screen.getByTestId('leaderboard-actions-user-1'));

    fireEvent.click(screen.getByTestId('leaderboard-block'));
    expect(await screen.findByText(pa.errors.userNotFound)).toBeInTheDocument();
    expect(screen.getByTestId('leaderboard-block')).toBeInTheDocument();
  });
});
