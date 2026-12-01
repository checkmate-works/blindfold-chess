import { describe, expect, it } from "vitest";

import en from "../../../i18n/resources/en.json";
import {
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
    expect(screenTourPages((key) => key, "home")[0]).toEqual({
      key: "home.goal",
      title: "tour.home.goal.title",
      body: "tour.home.goal.body",
    });
  });
});
