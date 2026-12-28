import { describe, expect, it } from "vitest";

import { REPORT_DETAILS_MAX_LENGTH, reportDetailsProblem } from ".";

describe("reportDetailsProblem", () => {
  it("asks for details only when the reason is other", () => {
    expect(reportDetailsProblem("other", null)).toBe("detailsRequired");
    expect(reportDetailsProblem("spam", null)).toBeNull();
    expect(reportDetailsProblem("other", "an offensive name")).toBeNull();
  });

  it("refuses details over the limit, rather than cutting them", () => {
    const atLimit = "x".repeat(REPORT_DETAILS_MAX_LENGTH);
    expect(reportDetailsProblem("spam", atLimit)).toBeNull();
    expect(reportDetailsProblem("spam", `${atLimit}x`)).toBe("detailsTooLong");
  });
});
