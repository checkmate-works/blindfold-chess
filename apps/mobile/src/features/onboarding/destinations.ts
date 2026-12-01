/** Entry points offered by the first-launch introduction. */
export type OnboardingDestination =
  | { kind: "practice-setup"; practice: "square-colors" | "route-planner" }
  | { kind: "ai-game" }
  | { kind: "practice-list" }
  | { kind: "dojo" };
