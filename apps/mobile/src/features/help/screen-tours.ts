/**
 * The pages of each screen's tour, in the order `ScreenTourSheet` shows
 * them. A page's texts are `tour.<tour>.<page>.title` / `.body` in the
 * dictionaries.
 *
 * @description
 * A tour says what the screen in front of the player is for, part by part.
 * The introduction (`/onboarding`) ends by opening one of these screens, and
 * the tour comes up over it, so the player is not dropped from a guided
 * slide onto a screen that explains nothing.
 *
 * - `home` opens only from the introduction: the home header's one slot is
 *   the way into mypage, so there is no "?" to open it again.
 * - `dojo` also opens from the "?" in the dojo tab's header.
 * - `practiceSetup` is the part of a practice setup screen's help that every
 *   module with a training mode shares (the screen, then its two modes);
 *   the module's own help pages follow it in the same sheet.
 */
export const SCREEN_TOURS = {
  home: ["goal", "tabs", "account"],
  dojo: ["ladder", "goal", "requirements", "journey"],
  practiceSetup: ["screen", "training", "challenge"],
} as const;

export type ScreenTour = keyof typeof SCREEN_TOURS;

/**
 * A tour's pages as `PagedSheet` pages.
 * tour.home.goal, tour.home.tabs, tour.home.account,
 * tour.dojo.ladder, tour.dojo.goal, tour.dojo.requirements, tour.dojo.journey,
 * tour.practiceSetup.screen, tour.practiceSetup.training, tour.practiceSetup.challenge
 * (each with .title and .body)
 */
export function screenTourPages(t: (key: string) => string, tour: ScreenTour) {
  return SCREEN_TOURS[tour].map((page) => ({
    key: `${tour}.${page}`,
    title: t(`tour.${tour}.${page}.title`),
    body: t(`tour.${tour}.${page}.body`),
  }));
}
