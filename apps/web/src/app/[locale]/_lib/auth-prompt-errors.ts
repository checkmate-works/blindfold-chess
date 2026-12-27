/**
 * Server Action error codes that `AuthPromptModal` answers: the viewer has to
 * sign in, or finish registration, before the action can go through. The
 * client cannot always tell on its own (a session that expired since the page
 * loaded, a member without a profile yet), so the prompt follows the server's
 * answer.
 */
const AUTH_PROMPT_ERRORS: ReadonlySet<string> = new Set(['signInRequired', 'profileRequired']);

export function needsAuthPrompt(errorCode: string): boolean {
  return AUTH_PROMPT_ERRORS.has(errorCode);
}
