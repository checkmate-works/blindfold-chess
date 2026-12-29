/**
 * `position_edit_requests.status` of a request a moderator removed.
 *
 * It is not one of `EDIT_REQUEST_STATUSES`: those are the states the proposer
 * and the position's owner move a request through, each with a badge in the
 * list, while a removed request is shown to nobody. The row is kept, with its
 * comment, as the evidence its reports were resolved against, as a removed
 * chunk edit request keeps its row.
 *
 * A reader that asks for `pending` leaves a removed request out by itself; one
 * that reads requests of any status has to exclude this value.
 */
export const POSITION_EDIT_REQUEST_STATUS_REMOVED = 'removed';
