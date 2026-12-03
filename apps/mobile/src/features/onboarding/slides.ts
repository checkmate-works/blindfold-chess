/**
 * The introduction's slides, in the order the app is used: practise, get
 * ranked, play the engine. The account slide comes last and is the only one
 * that asks for something.
 */
export const ONBOARDING_SLIDES = [
  "practice",
  "dojo",
  "play",
  "account",
] as const;

export type OnboardingSlide = (typeof ONBOARDING_SLIDES)[number];

/**
 * The slides one viewing shows. The account slide is for a guest only: a
 * replay from Help & About can be a signed-in player's, who has nothing to
 * register, and a build without accounts cannot open sign-up at all.
 */
export function onboardingSlides(guest: boolean): readonly OnboardingSlide[] {
  return guest
    ? ONBOARDING_SLIDES
    : ONBOARDING_SLIDES.filter((slide) => slide !== "account");
}

/**
 * How the introduction is left.
 *
 * - `skip`: out before the last slide. No explanation was asked for, so
 *   home opens without its tour.
 * - `home`: out from the last slide, with or without an account. Home opens
 *   with its tour.
 * - `sign-up`, `sign-in`: the account modal over home.
 */
export type OnboardingExit = "skip" | "home" | "sign-up" | "sign-in";
