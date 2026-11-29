import {
  type StorageBucketClient,
  removeStorageObjectsBestEffort,
} from '@/lib/supabase/remove-best-effort';

import { POST_IMAGES_BUCKET } from './validation';

export type { StorageBucketClient };

/**
 * Remove objects from the post-images bucket, logging instead of throwing on
 * failure (`removeStorageObjectsBestEffort`). Bytes that survive a failed
 * remove are swept by the daily reaper (`./reap-orphaned-images`) within 7
 * days. `context` is merged into both log lines to identify the post.
 */
export async function removePostImagesBestEffort(
  storageClient: StorageBucketClient | Promise<StorageBucketClient>,
  paths: string[],
  logPrefix: string,
  context: Record<string, unknown>
): Promise<void> {
  await removeStorageObjectsBestEffort(
    storageClient,
    POST_IMAGES_BUCKET,
    paths,
    logPrefix,
    context
  );
}
