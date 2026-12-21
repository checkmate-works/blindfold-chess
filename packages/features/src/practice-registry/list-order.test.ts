import { describe, expect, it } from "vitest";

import { PRACTICE_LIST_ORDER, sortByPracticeListOrder } from "./list-order";
import { PRACTICE_MENU_TYPES } from "./registry";

describe("PRACTICE_LIST_ORDER", () => {
  it("lists every registered module exactly once", () => {
    expect([...PRACTICE_LIST_ORDER].sort()).toEqual(
      [...PRACTICE_MENU_TYPES].sort(),
    );
  });
});

describe("sortByPracticeListOrder", () => {
  it("puts the items into the list's order", () => {
    const items = [
      { menuType: "puzzle" as const },
      { menuType: "square_colors" as const },
      { menuType: "coordinate_quiz" as const },
    ];
    expect(
      sortByPracticeListOrder(items, (item) => item.menuType).map(
        (item) => item.menuType,
      ),
    ).toEqual(["coordinate_quiz", "square_colors", "puzzle"]);
  });

  it("leaves the input array as it was", () => {
    const items = ["puzzle", "coordinate_quiz"] as const;
    sortByPracticeListOrder(items, (item) => item);
    expect(items).toEqual(["puzzle", "coordinate_quiz"]);
  });
});
