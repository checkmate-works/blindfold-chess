/**
 * Minimal supabase-client surface needed to remove storage objects. Captured
 * as a structural type so callers can pass either the user-scoped session
 * client or the admin (service-role) client without pulling in either
 * supabase factory directly.
 */
export type StorageBucketClient = {
  storage: {
    from: (bucket: string) => {
      remove: (paths: string[]) => Promise<{ error: { message: string } | null }>;
    };
  };
};

/**
 * Remove objects from `bucket`, logging instead of throwing on failure. For
 * callers whose Postgres change is already the source of truth: a failed
 * remove must not undo it or turn the response into an error, because the
 * row no longer points at the bytes and at worst they are left orphaned.
 *
 * Both failure shapes are absorbed — the `{ error }` the storage API returns
 * and a throw from the client (a network failure, or the client failing to
 * be created). The client may be passed as a promise so a caller that
 * creates it on the spot gets the latter treated the same as a failed
 * remove. `context` is merged into both log lines to identify the object.
 */
export async function removeStorageObjectsBestEffort(
  storageClient: StorageBucketClient | Promise<StorageBucketClient>,
  bucket: string,
  paths: string[],
  logPrefix: string,
  context: Record<string, unknown>
): Promise<void> {
  try {
    const { error } = await (await storageClient).storage.from(bucket).remove(paths);
    if (error) {
      console.warn(`${logPrefix}: storage remove returned error`, {
        ...context,
        message: error.message,
      });
    }
  } catch (err) {
    console.warn(`${logPrefix}: storage remove threw`, {
      ...context,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
