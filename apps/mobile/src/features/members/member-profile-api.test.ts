import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: what the screen sees of a refused follow is
// the code it reads out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  countryFlag,
  fetchMemberProfile,
  memberFollowErrorKey,
  memberFollowPath,
  memberProfilePath,
  parseMemberProfile,
  setMemberFollow,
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
    expect(
      parseMemberProfile({ member: MEMBER, self: false, following: true }),
    ).toEqual({ ...MEMBER, self: false, following: true });
  });

  it("reads whether the viewer follows the member", () => {
    expect(
      parseMemberProfile({ member: MEMBER, self: false, following: false }),
    ).toMatchObject({ following: false });
  });

  it("reads a follow state the server did not send as unknown, not as unfollowed", () => {
    expect(parseMemberProfile({ member: MEMBER, self: false })).toMatchObject({
      following: null,
    });
    expect(
      parseMemberProfile({ member: MEMBER, self: false, following: "yes" }),
    ).toMatchObject({ following: null });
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

describe("setMemberFollow", () => {
  beforeEach(() => api.mockReset());

  it("follows with POST and unfollows with DELETE on the member's follow path", async () => {
    expect(memberFollowPath("a b")).toBe("/members/a%20b/follow");

    api.mockResolvedValue(json({ following: true }));
    expect(await setMemberFollow("a b", true)).toEqual({ following: true });
    expect(api).toHaveBeenLastCalledWith("/members/a%20b/follow", {
      method: "POST",
    });

    api.mockResolvedValue(json({ following: false }));
    expect(await setMemberFollow("a b", false)).toEqual({ following: false });
    expect(api).toHaveBeenLastCalledWith("/members/a%20b/follow", {
      method: "DELETE",
    });
  });

  it("does not take an answer that contradicts the request for a success", async () => {
    api.mockResolvedValue(json({ following: false }));
    expect(await setMemberFollow("alice", true)).toEqual({
      error: "serverError",
    });
    api.mockResolvedValue(json({}));
    expect(await setMemberFollow("alice", false)).toEqual({
      error: "serverError",
    });
  });

  it("answers the code of a refusal or of a call that got no response", async () => {
    api.mockResolvedValue(json({ error: "rateLimited" }, 429));
    expect(await setMemberFollow("alice", true)).toEqual({
      error: "rateLimited",
    });
    api.mockResolvedValue("offline");
    expect(await setMemberFollow("alice", true)).toEqual({ error: "offline" });
  });
});

describe("memberFollowErrorKey", () => {
  it("has words for what the player can act on, and one generic line for the rest", () => {
    expect(memberFollowErrorKey("rateLimited")).toBe(
      "memberProfile.followErrors.rateLimited",
    );
    expect(memberFollowErrorKey("offline")).toBe(
      "memberProfile.followErrors.offline",
    );
    expect(memberFollowErrorKey("notFound")).toBe(
      "memberProfile.followErrors.notFound",
    );
    expect(memberFollowErrorKey("banned")).toBe(
      "memberProfile.followErrors.generic",
    );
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
