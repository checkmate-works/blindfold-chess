import { describe, expect, it } from "vitest";

import { memberName } from "./member-name";

describe("memberName", () => {
  it("prefers the display name", () => {
    expect(memberName({ displayName: "Ana", username: "ana99" })).toBe("Ana");
  });

  it("falls back to the username for an unset or empty display name", () => {
    expect(memberName({ displayName: null, username: "ana99" })).toBe("ana99");
    expect(memberName({ displayName: "", username: "ana99" })).toBe("ana99");
  });

  it("is null for a member with neither", () => {
    expect(memberName({ displayName: null, username: null })).toBeNull();
  });
});
