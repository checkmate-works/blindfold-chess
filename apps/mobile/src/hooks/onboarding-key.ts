/**
 * Where AsyncStorage keeps that the user has finished onboarding (any stored
 * value counts). A module of its own, without React Native, because the web
 * export's smoke check (`scripts/web-smoke.ts`) runs in Node and sets the
 * same key: were the two to differ, the check would only ever see the
 * onboarding screen, which has text and so passes.
 */
export const ONBOARDING_KEY = "HAS_COMPLETED_ONBOARDING";
