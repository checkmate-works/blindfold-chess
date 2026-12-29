import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';

import { mockChain } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

const chain = mockChain([]);

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: { select: () => chain },
}));
vi.mock('@/lib/moderation/block');

const { games } = await import('@/lib/db');
const { excludeBlockedAuthors } = await import('@/lib/moderation/block');
const { listSharedGames, sharedGamesOrderBy } = await import('./games-read');

const VIEWER = '11111111-1111-1111-1111-111111111111';

/** The SQL text of the condition passed to the chain's last `where`. */
function lastWhereSql(): string {
  const where = chain.where as ReturnType<typeof vi.fn>;
  return new PgDialect().sqlToQuery(where.mock.calls.at(-1)?.[0]).sql;
}

describe('listSharedGames', () => {
  it('leaves out the authors a signed-in viewer has a block with', async () => {
    vi.mocked(excludeBlockedAuthors).mockResolvedValueOnce(sql`blocked_filter` as never);

    await listSharedGames('new', 20, 0, VIEWER);

    expect(excludeBlockedAuthors).toHaveBeenCalledWith(games.authorId, VIEWER);
    expect(lastWhereSql()).toContain('blocked_filter');
  });

  it('asks for no filter on the anonymous gallery', async () => {
    await listSharedGames('new', 20, 0);

    expect(excludeBlockedAuthors).toHaveBeenCalledWith(games.authorId, undefined);
    expect(lastWhereSql()).not.toContain('author_id');
  });

  it("lists one author's games when asked to", async () => {
    await listSharedGames('strong', 20, 0, VIEWER, VIEWER);

    expect(lastWhereSql()).toContain('"games"."author_id" = ');
  });
});

describe('sharedGamesOrderBy', () => {
  const orderSql = (sort: 'new' | 'clean' | 'strong') =>
    sharedGamesOrderBy(sort).map((part) => new PgDialect().sqlToQuery(part).sql);

  it('orders every sort with the id last, so paging stays stable', async () => {
    expect(orderSql('new')).toEqual(['"games"."id" desc']);
    expect(orderSql('clean')).toEqual([
      '"games"."clean_rate" DESC NULLS LAST',
      '"games"."id" desc',
    ]);
    expect(orderSql('strong')).toEqual(['"games"."engine_elo" desc', '"games"."id" desc']);
  });
});
