import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import {
  publiclyVisibleArticle,
  publiclyVisibleEditorialArticle,
  publiclyVisibleMemberArticle,
} from './articles-visibility';

function render(condition: SQL | undefined) {
  return new PgDialect().sqlToQuery(condition!);
}

describe('publiclyVisibleArticle', () => {
  it('requires the published status and a published_at timestamp', () => {
    const { sql, params } = render(publiclyVisibleArticle());

    expect(sql).toContain('"articles"."status" = $1');
    expect(sql).toContain('"articles"."published_at" is not null');
    expect(params).toEqual(['published']);
  });

  it('does not restrict the origin, so the detail page reads both kinds', () => {
    expect(render(publiclyVisibleArticle()).sql).not.toContain('"origin"');
  });
});

describe('publiclyVisibleEditorialArticle', () => {
  it('is publiclyVisibleArticle restricted to editorial articles', () => {
    const { sql, params } = render(publiclyVisibleEditorialArticle());

    expect(sql).toContain(render(publiclyVisibleArticle()).sql);
    expect(sql).toContain('"articles"."origin" = $2');
    expect(params).toEqual(['published', 'editorial']);
  });
});

describe('publiclyVisibleMemberArticle', () => {
  it('is publiclyVisibleArticle restricted to member articles', () => {
    const { sql, params } = render(publiclyVisibleMemberArticle());

    expect(sql).toContain(render(publiclyVisibleArticle()).sql);
    expect(sql).toContain('"articles"."origin" = $2');
    expect(params).toEqual(['published', 'member']);
  });
});
