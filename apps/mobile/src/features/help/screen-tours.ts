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
 */
export const SCREEN_TOURS = {
  home: ["goal", "tabs", "account"],
  dojo: ["ladder", "goal", "requirements", "journey"],
} as const;

export type ScreenTour = keyof typeof SCREEN_TOURS;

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
 * (`dojo-ladder`), not the web's ids.
 *
 * A page whose id no mounted view has registered simply opens as a plain
 * page with no lift and no hole.
 *
 * Home's `tabs` and `account` pages have no target on purpose: what they
 * point to is the tab bar (the `account` page's mypage is its last tab),
 * and the tab bar cannot be a target. It is the OS's own (`NativeTabs`),
 * not a React Native view, so there is nothing to register and nothing
 * React Native can measure for the hole.
 *
 * Where the bar sits is the OS's choice too, not the app's. Checked on
 * iPadOS 26.5 and Android 16: at the bottom on phones and on an Android
 * tablet (a Pixel Tablet, 1280×800dp, keeps the bottom bar), and as a pill
 * at the top centre, on the header's row, in a wide iPad window (an iPad
 * Air 11 full screen in either orientation; an iPad window about 660pt
 * wide is compact and keeps the bottom bar). So these two pages point at
 * the tabs by name ("the My Page tab") and never say where on the screen
 * they are ("the tabs below" would be wrong on an iPad); a test holds
 * every untargeted page to that in every language.
 *
 * Should a text ever need to differ with the bar's position, choose it
 * here, in this file's data (a page per placement, say), not with a branch
 * in the sheet or the spotlight: the placement is a fact about the window,
 * and the components stay free of it.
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
};

/**
 * A tour's pages as `PagedSheet` pages. A page listed in
 * `SCREEN_TOUR_TARGETS` carries its target as `spotlight`; the others have
 * no `spotlight` key at all.
 * tour.home.goal, tour.home.tabs, tour.home.account,
 * tour.dojo.ladder, tour.dojo.goal, tour.dojo.requirements, tour.dojo.journey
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
