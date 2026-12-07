import { describe, expect, it } from "vitest";

import { suggestEmailDomain } from "./email-domain-suggestion";

describe("suggestEmailDomain", () => {
  it.each([
    ["someone+qa2@gnail.com", "someone+qa2@gmail.com"],
    ["someone@gmail.con", "someone@gmail.com"],
    ["someone@gmial.com", "someone@gmail.com"],
    ["someone@gmai.com", "someone@gmail.com"],
    ["someone@gmailcom", "someone@gmail.com"],
    ["someone@hotmial.com", "someone@hotmail.com"],
    ["someone@yahoo.co.pj", "someone@yahoo.co.jp"],
    ["someone@docomo.ne.pj", "someone@docomo.ne.jp"],
    ["someone@icloud.co", "someone@icloud.com"],
  ])("corrects %s", (typed, expected) => {
    expect(suggestEmailDomain(typed)).toBe(expected);
  });

  it("matches the domain case-insensitively and keeps the local part as typed", () => {
    expect(suggestEmailDomain("  Some.One@GNAIL.com ")).toBe(
      "Some.One@gmail.com",
    );
  });

  it.each([
    "someone@gmail.com",
    "someone@yahoo.co.jp",
    "someone@ymail.com",
    "someone@mail.com",
    "someone@me.com",
    "someone@mac.com",
    "someone@example.com",
    "someone@company.co.jp",
    "someone@gmail.co.uk.example",
  ])("leaves %s alone", (typed) => {
    expect(suggestEmailDomain(typed)).toBeNull();
  });

  it.each(["", "someone", "someone@", "@gmail.com"])(
    "has nothing to say about the incomplete %j",
    (typed) => {
      expect(suggestEmailDomain(typed)).toBeNull();
    },
  );
});
