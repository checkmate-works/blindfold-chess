import { describe, expect, it } from 'vitest';

import { buildReportHref } from './report-href';

describe('buildReportHref', () => {
  it('points at the locale report page with the target and return path', () => {
    expect(
      buildReportHref('ja', 'topic_post', '00000000-0000-4000-8000-000000000001', '/ja/topics/x')
    ).toBe(
      '/ja/report?type=topic_post&id=00000000-0000-4000-8000-000000000001&next=%2Fja%2Ftopics%2Fx'
    );
  });

  it('builds the report page link for a published game', () => {
    expect(buildReportHref('en', 'game', 'gid', '/en/games/shared/gid')).toBe(
      '/en/report?type=game&id=gid&next=%2Fen%2Fgames%2Fshared%2Fgid'
    );
  });

  it('builds the report page link for a member article, returning to the article', () => {
    expect(buildReportHref('ja', 'article', 'aid', '/ja/articles/my-article')).toBe(
      '/ja/report?type=article&id=aid&next=%2Fja%2Farticles%2Fmy-article'
    );
  });

  it('encodes a return path that carries its own query string', () => {
    const href = buildReportHref('en', 'user', 'id', '/en/u/a?tab=posts&page=2');
    expect(new URL(href, 'https://example.test').searchParams.get('next')).toBe(
      '/en/u/a?tab=posts&page=2'
    );
  });
});
