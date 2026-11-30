import { describe, expect, it } from "vitest";

import { sampleExpActivity } from "./activity-sample";
import { activityDays, activityShares } from "./activity-week";

describe("sampleExpActivity", () => {
  const asOf = new Date("2026-11-30T09:00:00Z");
  const sample = sampleExpActivity(asOf);

  it("fills the week the chart draws, ending on asOf's UTC day", () => {
    const days = activityDays(sample);
    expect(days).toHaveLength(7);
    expect(days.at(-1)?.day).toBe("2026-11-30");
    expect(days.filter((d) => d.exp > 0).length).toBeGreaterThan(4);
  });

  it("keeps each day's total equal to its split", () => {
    for (const [day, total] of Object.entries(sample.daily)) {
      const split = Object.values(sample.dailyByModule[day] ?? {});
      expect(split.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("splits only between practices the app has", () => {
    const shares = activityShares(
      sample,
      activityDays(sample).map((d) => d.day),
    );
    expect(shares.map((s) => s.module)).not.toContain("unknown");
  });
});
