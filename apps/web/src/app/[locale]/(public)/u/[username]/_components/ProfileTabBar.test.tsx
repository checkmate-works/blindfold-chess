import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { LinkTabItem } from '@/app/[locale]/_components/LinkTabs';

import { ProfileTabBar } from './ProfileTabBar';

vi.mock('@/app/[locale]/_components/LinkTabs', () => ({
  LinkTabs: ({ items }: { items: LinkTabItem[] }) => (
    <ul>
      {items.map((item) => (
        <li key={item.value} data-testid={`tab-${item.value}`}>
          {item.label}
        </li>
      ))}
    </ul>
  ),
}));

const labels = {
  timelineTab: 'Timeline',
  topicsTab: 'Topics',
  problemsTab: 'Problems',
  gamesTab: 'Games',
  articlesTab: 'Articles',
};

function renderTabBar(props: { articlesCount: number; activeTab?: 'timeline' | 'articles' }) {
  render(
    <ProfileTabBar
      username="alice"
      topicsCount={1}
      problemsCount={2}
      gamesCount={3}
      articlesCount={props.articlesCount}
      activeTab={props.activeTab ?? 'timeline'}
      locale="en"
      labels={labels}
    />
  );
}

describe('ProfileTabBar', () => {
  it('leaves the articles tab out for a member with no published article', () => {
    renderTabBar({ articlesCount: 0 });

    expect(screen.queryByTestId('tab-articles')).not.toBeInTheDocument();
    expect(screen.getByTestId('tab-games')).toBeInTheDocument();
  });

  it('shows the articles tab with its count once the member has published one', () => {
    renderTabBar({ articlesCount: 2 });

    expect(screen.getByTestId('tab-articles')).toHaveTextContent('Articles 2');
  });

  it('keeps the articles tab on the articles page itself even at zero', () => {
    renderTabBar({ articlesCount: 0, activeTab: 'articles' });

    expect(screen.getByTestId('tab-articles')).toBeInTheDocument();
  });
});
