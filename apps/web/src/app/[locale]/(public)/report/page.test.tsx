import type { ReactNode } from 'react';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReportTarget } from '@/lib/moderation/reports/targets';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));

vi.mock('@/lib/auth', () => ({
  getAuthenticatedUser: vi.fn(),
  userHasProfile: vi.fn(),
}));
vi.mock('@/lib/moderation/ban', () => ({ isUserBanned: vi.fn() }));
vi.mock('@/lib/moderation/block', () => ({ hasBlocked: vi.fn() }));
vi.mock('@/lib/moderation/reports/targets', () => ({
  loadReportTarget: vi.fn(),
  loadReportTargetForAdmin: vi.fn(),
}));

vi.mock('@/app/[locale]/_components', () => ({
  PageLayout: ({ title, children }: { title: ReactNode; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock('@/app/[locale]/_lib/metadata', () => ({ resolveTitle: (title: string) => title }));

vi.mock('./_components/ReportForm', () => ({
  ReportForm: (props: { returnPath: string; blockHref: string | null }) => (
    <div data-testid="report-form" data-return={props.returnPath} data-block={props.blockHref} />
  ),
}));

const { getAuthenticatedUser, userHasProfile } = await import('@/lib/auth');
const { isUserBanned } = await import('@/lib/moderation/ban');
const { hasBlocked } = await import('@/lib/moderation/block');
const { loadReportTarget, loadReportTargetForAdmin } =
  await import('@/lib/moderation/reports/targets');
const { default: ReportPage, generateMetadata } = await import('./page');

const VIEWER_ID = '00000000-0000-4000-8000-0000000000bb';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000aa';
const TARGET_ID = '00000000-0000-4000-8000-000000000001';

const target: ReportTarget = {
  authorId: AUTHOR_ID,
  authorUsername: 'author',
  snapshot: { title: null, body: 'secret excerpt text', context: {}, attachments: [] },
  contentHash: 'h',
};

async function renderPage(query: Record<string, string | undefined>) {
  const element = await ReportPage({
    params: Promise.resolve({ locale: 'en' }),
    searchParams: Promise.resolve(query),
  });
  return render(element);
}

const validQuery = { type: 'topic_post', id: TARGET_ID, next: '/en/topics/abc' };

beforeEach(() => {
  vi.mocked(getAuthenticatedUser)
    .mockReset()
    .mockResolvedValue({ id: VIEWER_ID } as never);
  vi.mocked(userHasProfile).mockReset().mockResolvedValue(true);
  vi.mocked(isUserBanned).mockReset().mockResolvedValue(false);
  vi.mocked(hasBlocked).mockReset().mockResolvedValue(false);
  vi.mocked(loadReportTarget).mockReset().mockResolvedValue(target);
});

afterEach(() => {
  cleanup();
});

describe('ReportPage', () => {
  it('keeps the page out of search engines', async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('sends a banned member to the banned page', async () => {
    vi.mocked(isUserBanned).mockResolvedValue(true);
    await expect(renderPage(validQuery)).rejects.toThrow('NEXT_REDIRECT:/en/banned');
  });

  it.each([
    ['an unknown type', { ...validQuery, type: 'shared_game' }],
    ['a malformed id', { ...validQuery, id: 'not-a-uuid' }],
    ['a missing id', { ...validQuery, id: undefined }],
  ])('is a 404 for %s', async (_label, query) => {
    await expect(renderPage(query)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('asks a provisional member to finish registration instead of showing the form', async () => {
    vi.mocked(userHasProfile).mockResolvedValue(false);
    await renderPage(validQuery);

    expect(screen.getByText('profileRequired')).toBeDefined();
    expect(screen.getByRole('link', { name: 'profileRequiredLink' }).getAttribute('href')).toBe(
      '/en/mypage/setup-username'
    );
    expect(loadReportTarget).not.toHaveBeenCalled();
    expect(screen.queryByTestId('report-form')).toBeNull();
  });

  it('shows unavailable and no excerpt for a target the viewer cannot see', async () => {
    vi.mocked(loadReportTarget).mockResolvedValue(null);
    await renderPage(validQuery);

    expect(loadReportTarget).toHaveBeenCalledWith('topic_post', TARGET_ID, VIEWER_ID);
    expect(loadReportTargetForAdmin).not.toHaveBeenCalled();
    expect(screen.getByText('unavailable')).toBeDefined();
    expect(screen.queryByText(/secret excerpt text/)).toBeNull();
    expect(screen.queryByTestId('report-form')).toBeNull();
  });

  it('refuses the viewer their own content without a form', async () => {
    vi.mocked(loadReportTarget).mockResolvedValue({ ...target, authorId: VIEWER_ID });
    await renderPage(validQuery);

    expect(screen.getByText('ownContent')).toBeDefined();
    expect(screen.queryByTestId('report-form')).toBeNull();
  });

  it('shows the target kind, an excerpt and the form', async () => {
    await renderPage(validQuery);

    expect(screen.getByText('targetLabel.topic_post')).toBeDefined();
    expect(screen.getByText('secret excerpt text')).toBeDefined();
    const form = screen.getByTestId('report-form');
    expect(form.getAttribute('data-return')).toBe('/en/topics/abc');
    expect(form.getAttribute('data-block')).toBe('/en/u/author/block');
  });

  it('names a reported member article as an article and returns to its page', async () => {
    await renderPage({ type: 'article', id: TARGET_ID, next: '/en/articles/my-article' });

    expect(loadReportTarget).toHaveBeenCalledWith('article', TARGET_ID, VIEWER_ID);
    expect(screen.getByText('targetLabel.article')).toBeDefined();
    expect(screen.getByTestId('report-form').getAttribute('data-return')).toBe(
      '/en/articles/my-article'
    );
  });

  it('cuts a long body to the first 200 characters', async () => {
    vi.mocked(loadReportTarget).mockResolvedValue({
      ...target,
      snapshot: { ...target.snapshot, body: 'a'.repeat(300) },
    });
    await renderPage(validQuery);

    expect(screen.getByText(`${'a'.repeat(200)}…`)).toBeDefined();
  });

  it('shows the empty placeholder for a target with no text', async () => {
    vi.mocked(loadReportTarget).mockResolvedValue({
      ...target,
      snapshot: { ...target.snapshot, body: null },
    });
    await renderPage(validQuery);

    expect(screen.getByText('preview.empty')).toBeDefined();
  });

  it('does not offer to block an author the viewer has already blocked', async () => {
    vi.mocked(hasBlocked).mockResolvedValue(true);
    await renderPage(validQuery);

    expect(screen.getByTestId('report-form').getAttribute('data-block')).toBeNull();
  });

  it('falls back to the locale home for an unsafe return path', async () => {
    await renderPage({ ...validQuery, next: 'https://evil.example/' });

    expect(screen.getByTestId('report-form').getAttribute('data-return')).toBe('/en');
  });
});
