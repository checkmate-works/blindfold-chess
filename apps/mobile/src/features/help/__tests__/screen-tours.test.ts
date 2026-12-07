import { describe, expect, it } from "vitest";

import en from "../../../i18n/resources/en.json";
import {
  DOJO_GOAL_TARGET,
  DOJO_JOURNEY_TARGET,
  DOJO_LADDER_TARGET,
  DOJO_REQUIREMENTS_TARGET,
  HOME_ACCOUNT_TARGET,
  HOME_GOAL_TARGET,
  PRACTICE_SETUP_CHALLENGE_TARGET,
  PRACTICE_SETUP_TRAINING_TARGET,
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
  it("points the setup walk's training and challenge pages at the two mode buttons", () => {
    const pages = screenTourPages((key) => key, "practiceSetup");
    expect(
      Object.fromEntries(pages.map((page) => [page.key, page.spotlight])),
    ).toEqual({
      "practiceSetup.screen": undefined,
      "practiceSetup.training": PRACTICE_SETUP_TRAINING_TARGET,
      "practiceSetup.challenge": PRACTICE_SETUP_CHALLENGE_TARGET,
    });
  });

  it("points home's pages at the top card and the mypage button, not at the tab bar under the sheet", () => {
    const pages = screenTourPages((key) => key, "home");
    expect(
      Object.fromEntries(pages.map((page) => [page.key, page.spotlight])),
    ).toEqual({
      "home.goal": HOME_GOAL_TARGET,
      "home.tabs": undefined,
      "home.account": HOME_ACCOUNT_TARGET,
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
