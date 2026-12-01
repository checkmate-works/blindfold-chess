/**
 * Where the introduction can end. Every one but `ai-game` opens with the
 * screen's tour up (`onboarding-routes.ts`).
 */
export type OnboardingDestination =
  | { kind: "practice-setup"; practice: "square-colors" | "route-planner" }
  | { kind: "ai-game" }
  | { kind: "dojo" }
  | { kind: "home" };
