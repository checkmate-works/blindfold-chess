import { describe, expect, it } from "vitest";

import { suggestEmailDomain } from "./email-domain-suggestion";

// How a slip is judged is tested in the `email-domain-suggestion` package.
// These cases pin only what this app chooses: which presets are in.
describe("suggestEmailDomain", () => {
  it("corrects a slip on a worldwide provider", () => {
    expect(suggestEmailDomain("someone@gnail.com")).toBe("someone@gmail.com");
  });

  it("corrects a slip on a Japanese provider", () => {
    expect(suggestEmailDomain("someone@yahoo.co.pj")).toBe(
      "someone@yahoo.co.jp",
    );
  });

  it("suggests nothing for a slip on a Japanese carrier, whose preset is not chosen", () => {
    expect(suggestEmailDomain("someone@docomo.ne.pj")).toBeNull();
  });
});
