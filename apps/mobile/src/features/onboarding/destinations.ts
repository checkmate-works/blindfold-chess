/** Entry points offered by the first-launch introduction. */
export type OnboardingDestination =
  { kind: "training"; practice: "coordinate-quiz" } | { kind: "practice-list" };
