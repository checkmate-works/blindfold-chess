export {
  APPLE_OAUTH_SCOPES,
  type KnownAuthProvider,
  isKnownAuthProvider,
} from "./auth-provider";
export { suggestEmailDomain } from "./email-domain-suggestion";
export {
  type IdentityRemovalBlocker,
  type IdentityRemovalDecision,
  type LinkedIdentity,
  type LoginMethods,
  evaluateIdentityRemoval,
  hasWebLoginMethod,
} from "./login-methods";
export { MIN_PASSWORD_LENGTH } from "./password";
