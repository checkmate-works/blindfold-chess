import { describe, expect, it } from "vitest";

import type { DatePeriod } from "../utils/period-utils";
import { DASHBOARD_PERIODS, getNavigablePreviousPeriod } from "./periods";

describe("getNavigablePreviousPeriod", () => {
  it("leads from the current week and month to the one before", () => {
    expect(getNavigablePreviousPeriod("thisWeek")).toBe("lastWeek");
    expect(getNavigablePreviousPeriod("thisMonth")).toBe("lastMonth");
  });

  it("has nowhere to go from last week or last month", () => {
    expect(getNavigablePreviousPeriod("lastWeek")).toBeNull();
    expect(getNavigablePreviousPeriod("lastMonth")).toBeNull();
  });

  it("only ever leads to a period the dashboard offers", () => {
    for (const period of DASHBOARD_PERIODS) {
      const previous = getNavigablePreviousPeriod(period);
      if (previous !== null) expect(DASHBOARD_PERIODS).toContain(previous);
    }
  });

  it("has nowhere to go from a value that is not a period", () => {
    expect(getNavigablePreviousPeriod("thisYear" as DatePeriod)).toBeNull();
  });
});
