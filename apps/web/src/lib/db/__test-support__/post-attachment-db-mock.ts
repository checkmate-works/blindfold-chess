import type { Mock } from 'vitest';

import { whereThenLimit } from './query-chain';
import { actualDbSchema } from './schema-actual';

/** The spies a test of an attach-to-a-post action wires into the `@/lib/db` double. */
export type PostAttachmentDbSpies = {
  /** Rows of the lookup that finds the post. */
  selectWhere: Mock;
  /** Records the values handed to `insert(...).values(...)`. */
  insertValues: Mock;
  /** The row `.returning()` yields for the inserted attachment. */
  insertReturning: Mock;
};

/**
 * The `@/lib/db` stand-in the attach-a-position and attach-a-video actions
 * need: the real tables, a select that finds the post and an insert that
 * returns the attachment.
 *
 * The spies arrive behind a thunk rather than as a plain object: `vi.mock`
 * factories run while the test module's own top-level `const mockX = vi.fn()`
 * bindings are still in their temporal dead zone, so the call site can hand
 * over a closure but not the spies themselves.
 */
export async function postAttachmentDbMock(spies: () => PostAttachmentDbSpies) {
  return {
    ...(await actualDbSchema()),
    db: {
      select: () => ({
        from: () => ({
          where: (...args: unknown[]) => whereThenLimit(spies().selectWhere)(...args),
        }),
      }),
      insert: () => ({
        values: (...args: unknown[]) => {
          spies().insertValues(...args);
          return { returning: () => spies().insertReturning() };
        },
      }),
    },
  };
}
