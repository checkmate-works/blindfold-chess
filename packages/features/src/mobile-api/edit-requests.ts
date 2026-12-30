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
