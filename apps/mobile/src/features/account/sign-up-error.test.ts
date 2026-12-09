import { describe, expect, it } from "vitest";

import { signUpErrorOf } from "./sign-up-error";

describe("signUpErrorOf", () => {
  it("puts a password rule the server rejected under the password field", () => {
    expect(signUpErrorOf("password:tooShort")).toEqual({
      field: "password",
      key: "account.validation.password.tooShort",
    });
  });

  it("gives a rate limit to the form, not a field", () => {
    expect(signUpErrorOf("rateLimited")).toEqual({
      field: null,
      key: "account.signUp.rateLimited",
    });
  });

  it("gives any other failure, or none, the form's generic message", () => {
    for (const code of ["signUpFailed", "offline", null, undefined]) {
      expect(signUpErrorOf(code)).toEqual({
        field: null,
        key: "account.signUp.emailSignUpError",
      });
    }
  });
});
