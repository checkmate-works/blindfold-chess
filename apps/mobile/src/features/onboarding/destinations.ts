/** Entry points offered by the first-launch introduction. */
export type OnboardingDestination =
  | { kind: "training"; practice: "square-colors" | "route-planner" }
  | { kind: "ai-game" }
  | { kind: "practice-list" };
