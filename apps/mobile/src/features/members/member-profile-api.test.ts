import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  countryFlag,
  fetchMemberProfile,
  memberProfilePath,
  parseMemberProfile,
} from "./member-profile-api";

const api = vi.mocked(callMobileApi);

const MEMBER = {
  userId: "u2",
  username: "alice",
  displayName: "Alice",
  avatarUrl: "https://storage.test/a.webp",
  bio: "Club player.",
  flair: "🔥",
  country: "JP",
  rankSlug: "3kyu",
};

describe("memberProfilePath", () => {
  it("names the member's route, the username encoded", () => {
    expect(memberProfilePath("a b")).toBe("/members/a%20b");
  });
});

describe("parseMemberProfile", () => {
  it("reads every field the screen draws", () => {
    expect(parseMemberProfile({ member: MEMBER, self: false })).toEqual({
      ...MEMBER,
      self: false,
    });
  });

  it("drops a field the server may add later", () => {
    const profile = parseMemberProfile({
      member: { ...MEMBER, xUsername: "alice_x" },
      self: false,
    });
    expect(profile).not.toHaveProperty("xUsername");
  });

  it("reads a field of the wrong type, or an unknown rank, as absent", () => {
    expect(
      parseMemberProfile({
        member: { ...MEMBER, bio: 42, flair: undefined, rankSlug: "9dan" },
        self: false,
      }),
    ).toMatchObject({ bio: null, flair: null, rankSlug: null });
  });

  it("refuses a body without the member's id and username", () => {
    expect(
      parseMemberProfile({ member: { username: "a" }, self: false }),
    ).toBeUndefined();
    expect(parseMemberProfile({ member: MEMBER })).toBeUndefined();
    expect(parseMemberProfile(null)).toBeUndefined();
  });
});

describe("fetchMemberProfile", () => {
  beforeEach(() => api.mockReset());

  it("answers the profile", async () => {
    api.mockResolvedValue(json({ member: MEMBER, self: true }));
    expect(await fetchMemberProfile("alice")).toMatchObject({
      username: "alice",
      self: true,
    });
    expect(api).toHaveBeenCalledWith("/members/alice");
  });

  it("reads a 404 as notFound, whatever the reason the server had", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    expect(await fetchMemberProfile("alice")).toBe("notFound");
  });

  it("reads every other failure as failed", async () => {
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));
    expect(await fetchMemberProfile("alice")).toBe("failed");
    api.mockResolvedValue("offline");
    expect(await fetchMemberProfile("alice")).toBe("failed");
    api.mockResolvedValue(json({ member: null, self: false }));
    expect(await fetchMemberProfile("alice")).toBe("failed");
  });
});

describe("countryFlag", () => {
  it("spells a code as its two regional indicator letters", () => {
    expect(countryFlag("JP")).toBe("🇯🇵");
  });

  it("refuses anything but two capital letters", () => {
    expect(countryFlag("jp")).toBeNull();
    expect(countryFlag("JPN")).toBeNull();
  });
});
