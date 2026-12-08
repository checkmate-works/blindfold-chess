import { describe, expect, it } from "vitest";

import {
  type TimeZoneDays,
  isDeclaredCountryUnseen,
  summarizeTimeZoneCountries,
  timeZoneCountry,
} from "./time-zone-country";

describe("timeZoneCountry", () => {
  it("gives the country of a zone", () => {
    expect(timeZoneCountry("Asia/Tokyo")).toBe("JP");
    expect(timeZoneCountry("America/Los_Angeles")).toBe("US");
    expect(timeZoneCountry("Europe/Kyiv")).toBe("UA");
  });

  it("resolves the old names devices still report", () => {
    expect(timeZoneCountry("Asia/Calcutta")).toBe("IN");
    expect(timeZoneCountry("US/Pacific")).toBe("US");
    expect(timeZoneCountry("Europe/Kiev")).toBe("UA");
  });

  it("gives null for zones with no country and unknown names", () => {
    expect(timeZoneCountry("Etc/UTC")).toBeNull();
    expect(timeZoneCountry("UTC")).toBeNull();
    expect(timeZoneCountry("Etc/GMT+9")).toBeNull();
    expect(timeZoneCountry("Mars/Olympus")).toBeNull();
    expect(timeZoneCountry("toString")).toBeNull();
  });

  it("knows every zone the runtime knows", () => {
    const unknown = Intl.supportedValuesOf("timeZone").filter(
      (zone) =>
        !zone.startsWith("Etc/") &&
        zone !== "UTC" &&
        timeZoneCountry(zone) === null,
    );
    expect(
      unknown,
      "A zone newer than the table: run `node packages/features/scripts/generate-time-zone-countries.mjs` on a system with current tzdata",
    ).toEqual([]);
  });
});

function zone(
  timeZone: string,
  days: number,
  recentDays: number,
  firstDate: string,
  lastDate: string,
): TimeZoneDays {
  return { timeZone, days, recentDays, firstDate, lastDate };
}

describe("summarizeTimeZoneCountries", () => {
  it("has no country for a member who never practised", () => {
    expect(summarizeTimeZoneCountries([])).toEqual({
      primary: null,
      latest: null,
      countries: [],
    });
  });

  it("places a member who stays home in one country", () => {
    const summary = summarizeTimeZoneCountries([
      zone("Asia/Tokyo", 40, 40, "2026-10-01", "2026-12-07"),
    ]);
    expect(summary.primary).toBe("JP");
    expect(summary.latest).toBeNull();
  });

  it("keeps the home country during a trip and names where the member is now", () => {
    const summary = summarizeTimeZoneCountries([
      zone("Asia/Tokyo", 100, 55, "2026-01-01", "2026-12-01"),
      zone("America/New_York", 5, 5, "2026-12-03", "2026-12-07"),
    ]);
    expect(summary.primary).toBe("JP");
    expect(summary.latest).toBe("US");
  });

  it("moves the primary country once recent days are mostly elsewhere", () => {
    const summary = summarizeTimeZoneCountries([
      zone("Asia/Tokyo", 300, 20, "2025-01-01", "2026-10-01"),
      zone("Europe/London", 40, 40, "2026-10-02", "2026-12-07"),
    ]);
    expect(summary.primary).toBe("GB");
    expect(summary.latest).toBeNull();
    expect(summary.countries.map((c) => c.country)).toEqual(["JP", "GB"]);
  });

  it("adds up the zones of one country", () => {
    const summary = summarizeTimeZoneCountries([
      zone("America/New_York", 10, 10, "2026-11-01", "2026-11-20"),
      zone("America/Los_Angeles", 15, 15, "2026-11-21", "2026-12-07"),
      zone("Europe/Paris", 20, 20, "2026-10-01", "2026-10-31"),
    ]);
    expect(summary.primary).toBe("US");
    expect(summary.countries[0]).toEqual({
      country: "US",
      timeZones: ["America/Los_Angeles", "America/New_York"],
      days: 25,
      recentDays: 25,
      firstDate: "2026-11-01",
      lastDate: "2026-12-07",
    });
  });

  it("breaks a tie by the country practised in more recently", () => {
    const summary = summarizeTimeZoneCountries([
      zone("Asia/Tokyo", 10, 10, "2026-11-01", "2026-11-10"),
      zone("Asia/Seoul", 10, 10, "2026-11-11", "2026-11-20"),
    ]);
    expect(summary.primary).toBe("KR");
  });

  it("ignores old days outside the recent window for the primary country", () => {
    const summary = summarizeTimeZoneCountries([
      zone("Asia/Tokyo", 500, 0, "2024-01-01", "2025-01-01"),
      zone("Asia/Singapore", 60, 60, "2025-01-02", "2026-12-07"),
    ]);
    expect(summary.primary).toBe("SG");
  });

  it("leaves days in zones without a country out of the countries", () => {
    const summary = summarizeTimeZoneCountries([
      zone("Asia/Tokyo", 30, 30, "2026-11-01", "2026-12-01"),
      zone("Etc/UTC", 3, 3, "2026-12-05", "2026-12-07"),
    ]);
    expect(summary.primary).toBe("JP");
    expect(summary.latest).toBeNull();
    expect(summary.countries.map((c) => c.country)).toEqual(["JP"]);
  });
});

describe("isDeclaredCountryUnseen", () => {
  const livesInUsVisitsJapan = summarizeTimeZoneCountries([
    zone("America/Chicago", 80, 57, "2026-06-01", "2026-12-07"),
    zone("Asia/Tokyo", 3, 3, "2026-08-10", "2026-08-12"),
  ]);

  it("flags a declared country the member never practised in", () => {
    expect(isDeclaredCountryUnseen("KP", livesInUsVisitsJapan)).toBe(true);
  });

  it("accepts a declared country practised in only on a visit", () => {
    expect(isDeclaredCountryUnseen("JP", livesInUsVisitsJapan)).toBe(false);
    expect(isDeclaredCountryUnseen("US", livesInUsVisitsJapan)).toBe(false);
  });

  it("has nothing to compare without a declared country or a placed practice day", () => {
    expect(isDeclaredCountryUnseen(null, livesInUsVisitsJapan)).toBe(false);
    expect(isDeclaredCountryUnseen("", livesInUsVisitsJapan)).toBe(false);
    expect(isDeclaredCountryUnseen("KP", undefined)).toBe(false);
    expect(
      isDeclaredCountryUnseen(
        "KP",
        summarizeTimeZoneCountries([
          zone("Etc/UTC", 5, 5, "2026-12-01", "2026-12-05"),
        ]),
      ),
    ).toBe(false);
  });
});
