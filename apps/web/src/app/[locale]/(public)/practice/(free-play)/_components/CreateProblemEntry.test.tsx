import type { ComponentProps } from 'react';

import type { PositionDraftSummary } from '@blindfold-chess/features/position-draft';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CreateProblemEntry } from './CreateProblemEntry';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock('@/i18n/routing', () => ({
  Link: ({ locale: _locale, ...props }: ComponentProps<'a'> & { locale: string }) => (
    <a {...props} />
  ),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const draft = (id: string, over: Partial<PositionDraftSummary> = {}): PositionDraftSummary => ({
  id,
  kind: 'puzzle',
  title: null,
  fen: null,
  revision: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
  readable: true,
  unreadableReason: null,
  ...over,
});

async function renderEntry(drafts: PositionDraftSummary[]) {
  render(
    await CreateProblemEntry({
      kind: 'puzzle',
      basePath: '/practice/puzzle',
      namespace: 'practice.puzzle',
      drafts,
      locale: 'en',
      tourId: 'puzzle-list-create',
    })
  );
}
const hrefs = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'));

describe('CreateProblemEntry', () => {
  afterEach(cleanup);

  it('links straight to the empty form without a draft of the kind', async () => {
    await renderEntry([draft('m', { kind: 'memory' })]);
    expect(hrefs()).toEqual(['/practice/puzzle/new']);
  });

  // The phone's "+" shows no word, and the tour skips a step without a target.
  it.each([
    ['link', []],
    ['button', [draft('a')]],
  ] as const)('names the %s and marks it for the help tour', async (role, drafts) => {
    await renderEntry([...drafts]);
    const control = screen.getByRole(role, { name: 'list.createButton' });
    expect(control.getAttribute('data-tour-id')).toBe('puzzle-list-create');
  });

  it('offers a single draft beside a new problem, without the list', async () => {
    await renderEntry([draft('a')]);
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'list.createButton' }));
    expect(hrefs()).toEqual(['/en/practice/puzzle/new', '/en/practice/puzzle/new?draft=a']);
  });

  it('offers the newest of several and the list', async () => {
    await renderEntry([draft('b'), draft('a')]);
    fireEvent.click(screen.getByRole('button', { name: 'list.createButton' }));
    expect(hrefs()).toEqual([
      '/en/practice/puzzle/new',
      '/en/practice/puzzle/new?draft=b',
      '/en/mypage/drafts',
    ]);
  });
});
