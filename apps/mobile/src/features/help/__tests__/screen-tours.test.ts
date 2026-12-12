import { describe, expect, it } from "vitest";

import en from "../../../i18n/resources/en.json";
import es from "../../../i18n/resources/es.json";
import ja from "../../../i18n/resources/ja.json";
import ptBR from "../../../i18n/resources/pt-BR.json";
import {
  DOJO_GOAL_TARGET,
  DOJO_JOURNEY_TARGET,
  DOJO_LADDER_TARGET,
  DOJO_REQUIREMENTS_TARGET,
  HOME_GOAL_TARGET,
  SCREEN_TOUR_TARGETS,
  SCREEN_TOURS,
  screenTourPages,
  type ScreenTour,
} from "../screen-tours";

const tours = Object.keys(SCREEN_TOURS) as ScreenTour[];
const dictionary = en.tour as Record<
  string,
  Record<string, { title: string; body: string }>
>;

describe("screen tours", () => {
  // The other locales follow from the key-parity test.
  it.each(tours)("%s has a title and a body for every page", (tour) => {
    for (const page of SCREEN_TOURS[tour]) {
      expect(dictionary[tour][page].title).toBeTruthy();
      expect(dictionary[tour][page].body).toBeTruthy();
    }
  });

  it.each(tours)("%s has no text without a page", (tour) => {
    expect(Object.keys(dictionary[tour]).sort()).toEqual(
      [...SCREEN_TOURS[tour]].sort(),
    );
  });

  it("builds a page's texts from its tour and name", () => {
    expect(screenTourPages((key) => key, "home")[1]).toEqual({
      key: "home.tabs",
      title: "tour.home.tabs.title",
      body: "tour.home.tabs.body",
    });
  });
});

describe("screen tour spotlight targets", () => {
  it("points home's goal page at the top card and leaves the native tabs untargeted, mypage tab included", () => {
    const pages = screenTourPages((key) => key, "home");
    expect(
      Object.fromEntries(pages.map((page) => [page.key, page.spotlight])),
    ).toEqual({
      "home.goal": HOME_GOAL_TARGET,
      "home.tabs": undefined,
      "home.account": undefined,
    });
  });

  it("points every page of the dojo's tour at its part", () => {
    const pages = screenTourPages((key) => key, "dojo");
    expect(
      Object.fromEntries(pages.map((page) => [page.key, page.spotlight])),
    ).toEqual({
      "dojo.ladder": DOJO_LADDER_TARGET,
      "dojo.goal": DOJO_GOAL_TARGET,
      "dojo.requirements": DOJO_REQUIREMENTS_TARGET,
      "dojo.journey": DOJO_JOURNEY_TARGET,
    });
  });

  it("leaves the spotlight key off every page without a target", () => {
    for (const tour of tours) {
      for (const page of screenTourPages((key) => key, tour)) {
        if (page.spotlight === undefined) {
          expect(page).not.toHaveProperty("spotlight");
        }
      }
    }
  });

  it("names only pages that exist in their tour", () => {
    for (const [tour, targets] of Object.entries(SCREEN_TOUR_TARGETS)) {
      expect(tours).toContain(tour);
      for (const page of Object.keys(targets ?? {})) {
        expect(SCREEN_TOURS[tour as ScreenTour]).toContain(page);
      }
    }
  });
});

/**
 * Words that place something in the window, per locale. A page without a
 * spotlight target points at something the spotlight cannot reach, the
 * tabs, and where the OS puts the tabs depends on the device and the
 * window: at the bottom on phones and Android tablets, top centre on a wide
 * iPad window. Such a page names what it means instead, so none of these may
 * appear in its title or body.
 */
const WINDOW_POSITION_WORDS = [
  ["ja", ja, /画面の?[上下左右]|[上下]の(タブ|バー)/],
  ["en", en, /\b(below|above|bottom|top|left|right)\b/i],
  ["es", es, /\b(abajo|arriba|inferior|superior|izquierda|derecha)\b/i],
  [
    "pt-BR",
    ptBR,
    /\b(embaixo|abaixo|de baixo|em cima|acima|topo|inferior|superior|esquerda|direita)\b/i,
  ],
] as const;

describe("screen tour texts", () => {
  it("a page with no spotlight target does not say where on the screen it is", () => {
    for (const [locale, resources, positionWords] of WINDOW_POSITION_WORDS) {
      const texts = resources.tour as Record<
        string,
        Record<string, { title: string; body: string }>
      >;
      for (const tour of tours) {
        const targets: Partial<Record<string, string>> =
          SCREEN_TOUR_TARGETS[tour] ?? {};
        for (const page of SCREEN_TOURS[tour]) {
          if (targets[page] !== undefined) continue;
          for (const field of ["title", "body"] as const) {
            expect(
              texts[tour][page][field],
              `${locale} tour.${tour}.${page}.${field}: the OS places the tabs (bottom or top depending on the device and window), so an untargeted page names them and does not say where they are`,
            ).not.toMatch(positionWords);
          }
        }
      }
    }
  });
});
