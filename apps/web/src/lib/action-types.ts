/**
 * Standard result type for server actions.
 *
 * Callers narrow with `'error' in result`. Actions whose failure codes the
 * client switches on (to pick a translation key, open a specific dialog, …)
 * name them in `E` so the union survives the boundary instead of collapsing
 * to `string`.
 *
 * A new Server Action that reports success or failure as a value returns
 * this; one being migrated keeps its existing error codes and success
 * payload. The `ok`-flagged unions in `src/lib/**` and in pure helpers are a
 * different layer and stay as they are: convert them at the action boundary
 * (`repertoires/[id]/_actions/addLine.ts` does). Read-only, `void`,
 * `redirect`-on-success and status-polling actions are out of scope. So are
 * the existing `{ success: false; error }` responses (games/shared, practice
 * result saves, game comments and chunks): `handleServerActionError` emits
 * them and both `res.success` and the `use-chunk-link-staging` callback
 * contract consume them, so they can only move together. Do not adopt that
 * shape for a new action.
 *
 * @template T Additional fields to include on success (e.g., `{ id: string }`)
 * @template E The error codes this action can return; defaults to any string
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type ActionResult<T extends Record<string, unknown> = {}, E extends string = string> =
  ({ success: true } & T) | { error: E };
