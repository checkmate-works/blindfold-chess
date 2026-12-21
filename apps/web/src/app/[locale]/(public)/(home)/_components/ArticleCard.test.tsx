import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ArticleFeedData } from '../_lib/types';
import { ArticleCard } from './ArticleCard';

// --- Mocks ---

vi.mock('@/i18n/use-safe-translations');

// Own factory rather than the shared `__mocks__/routing`: `UserAvatar` also
// calls `useRouter` on render, which that mock leaves out. The locale is
// folded into the href the way next-intl's `Link` does, so the test sees the
// URL the reader would follow.
vi.mock('@/i18n/routing', () => ({
  Link: ({
    children,
    href,
    locale,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
    locale?: string;
  } & Record<string, unknown>) => (
    <a href={locale ? `/${locale}${href}` : href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

// --- Helpers ---

function makeData(overrides: Partial<ArticleFeedData> = {}): ArticleFeedData {
  return {
    id: 'article-1',
    slug: 'my-first-article',
    title: 'My First Article',
    excerpt: 'How I learned to see the board',
    author: {
      username: 'alice',
      displayName: 'Alice',
      avatarUrl: null,
      country: null,
      flair: null,
      supporterBadgeShape: null,
      supporterBadgeColor: null,
    },
    ...overrides,
  };
}

function renderCard(data: ArticleFeedData) {
  render(
    <ArticleCard
      data={data}
      createdAt="2026-12-18T00:00:00.000Z"
      locale="ja"
      justNowLabel="just now"
    />
  );
}

// --- Tests ---

describe('ArticleCard', () => {
  it('announces the article with its title and excerpt', () => {
    renderCard(makeData());

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('articlePublished')).toBeInTheDocument();
    expect(screen.getByText('My First Article')).toBeInTheDocument();
    expect(screen.getByText('How I learned to see the board')).toBeInTheDocument();
  });

  it("links to the article's page under the viewer's locale", () => {
    renderCard(makeData());

    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/ja/articles/my-first-article');
  });

  it('leaves the excerpt out when the article has none', () => {
    renderCard(makeData({ excerpt: null }));

    expect(screen.getByText('My First Article')).toBeInTheDocument();
    expect(screen.queryByText('How I learned to see the board')).toBeNull();
  });

  it('draws the anonymous author when the profile may not be shown', () => {
    renderCard(makeData({ author: null }));

    expect(screen.getByText('anonymousUser')).toBeInTheDocument();
  });

  it('offers no like button: the announcement row is not a like target', () => {
    renderCard(makeData());

    expect(screen.queryByRole('button', { name: /like/i })).toBeNull();
  });
});
