import { type SQL, and, not } from 'drizzle-orm';
import 'server-only';

import {
  chunkEditRequestTextPassedSql,
  chunkEditRequests,
  positionEditRequestTextPassedSql,
  positionEditRequests,
} from '@/lib/db/schema';

import { viewerOpenReportSql } from './viewer-open-report';

/** What each kind of edit request is reported as, with its table and its text check. */
const EDIT_REQUESTS = {
  chunk_edit_request: {
    table: chunkEditRequests,
    textPassedSql: chunkEditRequestTextPassedSql,
  },
  position_edit_request: {
    table: positionEditRequests,
    textPassedSql: positionEditRequestTextPassedSql,
  },
} as const;

/**
 * SQL: nothing about an edit request's text or its reports keeps it from
 * `ownerId`, the author of what it is for. Its text passed the text check,
 * and the author has no open report on the request or on its proposer.
 *
 * The lists of requests and the notifications about them share it, so that a
 * notification never announces a request its list leaves out. Two conditions
 * stay with the callers because they differ there: the request's status (a
 * list has only the pending ones, a notification outlives the answer), and
 * whether the proposer can be named (`nameableMemberSql`, which a
 * notification asks of its actor).
 */
export function editRequestShowableToOwnerSql(
  kind: keyof typeof EDIT_REQUESTS,
  ownerId: string
): SQL {
  const { table, textPassedSql } = EDIT_REQUESTS[kind];
  return and(
    textPassedSql(),
    not(viewerOpenReportSql(ownerId, kind, table.id)),
    not(viewerOpenReportSql(ownerId, 'user', table.proposerId))
  ) as SQL;
}
