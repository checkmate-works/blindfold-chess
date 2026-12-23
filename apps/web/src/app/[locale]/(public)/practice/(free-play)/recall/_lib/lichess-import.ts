/**
 * Result shape for `_actions/importLichessGame`. Kept in a plain module (no
 * `"use server"`) so the action file can `import type` it internally rather
 * than re-exporting it: Turbopack's Server Action transform can leave an
 * `export type { … }` re-export behind as a value reference, which throws a
 * `ReferenceError` on the first POST (`src/lib/use-server-type-imports.test.ts`
 * guards it).
 */
import type { ActionResult } from '@/lib/action-types';
import type { LichessFetchError } from '@/lib/games/lichess';

export type ImportLichessGameResult = ActionResult<
  { pgn: string },
  | 'not_lichess_url'
  | 'lichess_unsupported'
  // Every error of the fetch, so its result assigns cleanly. `invalid_id` is
  // among them but unreachable here in practice: `detectAttachmentInput` has
  // already validated the ID's shape before the fetch re-asserts it.
  | LichessFetchError
>;
