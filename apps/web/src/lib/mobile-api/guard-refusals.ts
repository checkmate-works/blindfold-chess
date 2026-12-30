/**
 * How the mobile API answers the two refusals every member's write can meet
 * whatever it writes: the terms not accepted yet, and a block between the
 * writer and the member written to.
 *
 * The web's cores report both as dictionary keys (`moderation.*`). The app
 * has names of its own for them, on which it opens the terms or says that
 * the member cannot be reached, so every route has to send the same ones.
 * The writes of problems and of shared games are the exception: they send
 * the web's key as it is, and the app reads it there.
 */
export const TERMS_REFUSAL = { error: 'termsAcceptanceRequired', status: 403 } as const;
export const BLOCKED_REFUSAL = { error: 'blocked', status: 403 } as const;
