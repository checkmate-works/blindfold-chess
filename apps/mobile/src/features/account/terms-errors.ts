/**
 * The error codes about the terms of service, as the mobile API sends them.
 */

/** The refusal of the routes for shared games and their comments. */
export const TERMS_REQUIRED_ERROR = "moderation.termsAcceptanceRequired";

/**
 * Whether the server refused a write because the member has not accepted the
 * terms in force. The routes for topics, chunks and articles send this under
 * another code than {@link TERMS_REQUIRED_ERROR}.
 */
export function isTermsRefusal(code: string): boolean {
  return code === TERMS_REQUIRED_ERROR || code === "termsAcceptanceRequired";
}

/**
 * Whether `code` is about the terms at all: a refusal, or the answer to an
 * acceptance of a version that is no longer the one in force. The words for
 * the member are the same, to accept the current terms.
 */
export function isTermsError(code: string): boolean {
  return isTermsRefusal(code) || code === "termsVersionMismatch";
}

/**
 * `code`, or a refusal's when the server says that the version accepted is
 * no longer the one in force: a form that has words for the refusal shows
 * them for both, since both ask the member to accept the current terms.
 */
export function mismatchAsTermsRefusal(code: string): string {
  return code === "termsVersionMismatch" ? "termsAcceptanceRequired" : code;
}
