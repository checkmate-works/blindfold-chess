import { ne } from 'drizzle-orm';

import {
  PUBLIC_CHUNK_EDIT_REQUEST_COLUMNS,
  type PublicChunkEditRequest,
  chunkEditRequests,
} from '@/lib/db';
import { makeEditRequestQueries } from '@/lib/edit-requests/queries-factory';

import { CHUNK_EDIT_REQUEST_STATUS_REMOVED } from './constants';

// A request is read as its public columns only: the list goes to the chunk
// page's Client Components, and the text check's verdict on a request is for
// the moderators' own queries.
const queries = makeEditRequestQueries<typeof chunkEditRequests, PublicChunkEditRequest>({
  table: chunkEditRequests,
  parentIdColumn: chunkEditRequests.chunkId,
  columns: PUBLIC_CHUNK_EDIT_REQUEST_COLUMNS,
  listed: ne(chunkEditRequests.status, CHUNK_EDIT_REQUEST_STATUS_REMOVED),
});

/** See {@link makeEditRequestQueries} for the shared read-side semantics. */
export const listEditRequestsForChunk = queries.listForParent;
export const countPendingEditRequestsForChunk = queries.countPendingForParent;
export const getEditRequestById = queries.getById;
export const getViewerPendingEditRequestForChunk = queries.getViewerPendingForParent;
