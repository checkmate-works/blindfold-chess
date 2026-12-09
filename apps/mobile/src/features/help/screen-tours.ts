import type { SheetPage } from "./PagedSheet";

/**
 * The pages of each screen's tour, in the order `ScreenTourSheet` shows
 * them. A page's texts are `tour.<tour>.<page>.title` / `.body` in the
 * dictionaries.
 *
 * @description
 * A tour says what the screen in front of the player is for, part by part.
 * The introduction (`/onboarding`), read to the end, lands on home with its
 * tour up, so the player is not dropped from a guided slide onto a screen
 * that explains nothing.
 *
 * - `home` opens only from the introduction. The home header's right side
 *   is left empty, as the play and practice tabs' are, so there is no "?"
 *   on home; a player sees the tour again by replaying the introduction
 *   from Help & About (a row of the mypage tab), which lands here with it.
 * - `dojo` opens from the "?" in the dojo tab's header.
 * - `practiceSetup` is the walk through a practice setup screen (the
 *   screen, then its two modes), at the head of its help sheet only on a
 *   setup opened with `?help=tour`; the module's own help pages follow it.
 *   The introduction used to open a setup that way; nothing does now.
 */
export const SCREEN_TOURS = {
  home: ["goal", "tabs", "account"],
  dojo: ["ladder", "goal", "requirements", "journey"],
  practiceSetup: ["screen", "training", "challenge"],
} as const;

export type ScreenTour = keyof typeof SCREEN_TOURS;

/** The setup screen's Training button, as a spotlight target. */
export const PRACTICE_SETUP_TRAINING_TARGET = "practice-setup-training";
/** The setup screen's Challenge button, as a spotlight target. */
export const PRACTICE_SETUP_CHALLENGE_TARGET = "practice-setup-challenge";
/** Home's top card, the next rank to aim for. */
export const HOME_GOAL_TARGET = "home-goal";
/** The dojo's belt ladder at the top. */
export const DOJO_LADDER_TARGET = "dojo-ladder";
/** The dojo's card for the next rank, with its stages. */
export const DOJO_GOAL_TARGET = "dojo-goal";
/** The dojo's list of the next rank's requirements. */
export const DOJO_REQUIREMENTS_TARGET = "dojo-requirements";
/**
 * One row of the dojo's list of ranks: the next rank's, or 1dan's once
 * every rank is earned. The whole list is taller than the room above the
 * help sheet on any phone, so the page points at the row the player is
 * most likely to open.
 */
export const DOJO_JOURNEY_TARGET = "dojo-journey";

/**
 * The part of the screen each tour page points at, as a spotlight target
 * id: the screen registers the view under that id (`useSpotlightTarget`)
 * and the page carries it as `SheetPage.spotlight`.
 *
 * @description
 * A page is matched to its part by id, as the web's tour finds its parts by
 * `data-tour-id`, so a target can live anywhere in the screen, even deep in
 * a module's own `children` (a piece selector), and be reached later
 * without threading refs through. The ids name the screen's part
 * (`practice-setup-training`), not the web's ids.
 *
 * A page whose id no mounted view has registered simply opens as a plain
 * page with no lift and no hole. So listing a page here changes nothing on
 * a screen that does not register the target: of the setups only the
 * diagonal quiz's does (`PracticeSetupScreen`'s `spotlightHelp`).
 *
 * Home's `tabs` and `account` pages have no target on purpose: what they
 * point to is the tab bar (the `account` page's mypage is its last tab),
 * which is at the bottom of the window, exactly where the help sheet sits,
 * and a hole under the sheet would point at nothing. The pages' texts name
 * the tabs instead.
 */
export const SCREEN_TOUR_TARGETS: {
  [T in ScreenTour]?: Partial<Record<(typeof SCREEN_TOURS)[T][number], string>>;
} = {
  home: {
    goal: HOME_GOAL_TARGET,
  },
  dojo: {
    ladder: DOJO_LADDER_TARGET,
    goal: DOJO_GOAL_TARGET,
    requirements: DOJO_REQUIREMENTS_TARGET,
    journey: DOJO_JOURNEY_TARGET,
  },
  practiceSetup: {
    training: PRACTICE_SETUP_TRAINING_TARGET,
    challenge: PRACTICE_SETUP_CHALLENGE_TARGET,
  },
};

/**
 * A tour's pages as `PagedSheet` pages. A page listed in
 * `SCREEN_TOUR_TARGETS` carries its target as `spotlight`; the others have
 * no `spotlight` key at all.
 * tour.home.goal, tour.home.tabs, tour.home.account,
 * tour.dojo.ladder, tour.dojo.goal, tour.dojo.requirements, tour.dojo.journey,
 * tour.practiceSetup.screen, tour.practiceSetup.training, tour.practiceSetup.challenge
 * (each with .title and .body)
 */
export function screenTourPages(
  t: (key: string) => string,
  tour: ScreenTour,
): SheetPage[] {
  const targets: Partial<Record<string, string>> =
    SCREEN_TOUR_TARGETS[tour] ?? {};
  return SCREEN_TOURS[tour].map((page) => {
    const spotlight = targets[page];
    return {
      key: `${tour}.${page}`,
      title: t(`tour.${tour}.${page}.title`),
      body: t(`tour.${tour}.${page}.body`),
      ...(spotlight === undefined ? {} : { spotlight }),
    };
  });
}
