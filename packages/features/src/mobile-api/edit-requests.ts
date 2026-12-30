/**
 * What the two kinds of edit request, a chunk's and a problem's, have in
 * common on the web, on the server and in the app.
 */

/**
 * The most characters the reason of an edit request may hold, once trimmed.
 * The server refuses a longer one and the forms stop at it. The column is
 * unbounded text; 2,000 characters cover a paragraph or two of reasons.
 */
export const EDIT_REQUEST_COMMENT_MAX_LENGTH = 2000;

/**
 * What can be done with a pending request: the owner of the chunk or the
 * problem accepts or rejects it, and its proposer withdraws it. It is also
 * the last part of the app's `POST …/edit-requests/<id>/<action>`.
 */
export const EDIT_REQUEST_ACTIONS = ["accept", "reject", "withdraw"] as const;
export type EditRequestAction = (typeof EDIT_REQUEST_ACTIONS)[number];
