import { renderWithIntl } from '@/i18n/__test-support__/render-with-intl';
import jaMessages from '@/messages/ja.json';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { LeaderboardRow } from '../_lib/types';
import { LeaderboardTable } from './LeaderboardTable';

vi.mock('@/i18n/routing');

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('next/image', () => ({ default: () => null }));

const PRIVACY_HREF = '/preferences?tab=privacy';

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
      <LeaderboardTable rows={rows} currentUserId="user-2" currentUserRank={null} locale="ja" />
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
        viewerHidden
      />
    );

    expect(privacyLink()).toHaveTextContent(jaMessages.leaderboard.hiddenNotice);
  });

  it('stays silent for a viewer who is not on this leaderboard', () => {
    renderWithJaIntl(
      <LeaderboardTable rows={rows} currentUserId="user-9" currentUserRank={null} locale="ja" />
    );

    expect(privacyLink()).toBeUndefined();
    expect(screen.queryByText(jaMessages.leaderboard.yourRow)).toBeNull();
  });

  it('stays silent for a signed-out viewer', () => {
    renderWithJaIntl(
      <LeaderboardTable rows={rows} currentUserId={null} currentUserRank={null} locale="ja" />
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
      />
    );

    expect(screen.getByText('3 問ミス · 1:15')).toBeInTheDocument();
  });
});
