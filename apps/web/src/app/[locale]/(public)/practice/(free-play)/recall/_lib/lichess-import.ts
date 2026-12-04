/**
 * Result shape for `_actions/importLichessGame`. Kept in a plain module (no
 * `"use server"`) so the action file can `import type` it internally rather
 * than re-exporting it: Turbopack's Server Action transform can leave an
 * `export type { … }` re-export behind as a value reference, which throws a
 * `ReferenceError` on the first POST (`src/lib/use-server-type-imports.test.ts`
 * guards it).
 */
import type { ActionResult } from '@/lib/action-types';

export type ImportLichessGameResult = ActionResult<
  { pgn: string },
  | 'not_lichess_url'
  | 'lichess_unsupported'
  // Re-asserted by `fetchLichessGamePgn` itself; unreachable here in
  // practice since `detectAttachmentInput` already validated the ID
  // shape, but kept in the union so its result type assigns cleanly.
  | 'invalid_id'
  | 'not_found'
  | 'rate_limited'
  | 'too_large'
  | 'fetch_failed'
>;
